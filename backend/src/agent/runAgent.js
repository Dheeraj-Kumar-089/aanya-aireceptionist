import { ConverseCommand, ConverseStreamCommand } from "@aws-sdk/client-bedrock-runtime";
import { Agent, BedrockModel } from "@strands-agents/sdk";
import { config } from "../config/config.js";
import { createBedrockClient, getAiAwsClientConfig } from "../config/db.js";
import { BEDROCK_TOOL_CONFIG, buildStrandsTools } from "../tools/clinicTools.js";

export function sanitizeSpokenText(text = "") {
  return String(text || "")
    .replace(/\*\*/g, "")
    .replace(/[`#]/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getGuardrailConfig() {
  if (!config.GUARDRAIL_ID) return undefined;
  return {
    guardrailIdentifier: config.GUARDRAIL_ID,
    guardrailVersion: config.GUARDRAIL_VERSION || "1",
  };
}

function splitCompleteSentences(buffer) {
  const sentences = [];
  let remaining = buffer;
  let match;
  while ((match = remaining.match(/^([\s\S]*?[.!?।])(\s+[\s\S]*)?$/))) {
    const sentence = sanitizeSpokenText(match[1]);
    if (sentence) sentences.push(sentence);
    remaining = match[2] || "";
    if (!remaining) break;
  }
  return { sentences, remaining };
}

/**
 * Primary adapter using @strands-agents/sdk with BedrockModel and sentence streaming.
 */
async function runStrandsAdapter({
  messages,
  plainTools,
  systemPrompt,
  onSentence,
  onToolStart,
  cancelSignal,
}) {
  const toolCalls = [];
  let booking = null;
  let escalated = false;

  const strandsTools = buildStrandsTools(plainTools, {
    onToolCall: async ({ phase, name, input, result }) => {
      if (phase === "start") {
        await onToolStart?.(name);
      } else if (phase === "end") {
        toolCalls.push({ tool: name, input, result });
        if (name === "bookSlot" && result?.success) booking = result.booking;
        if (name === "escalateToStaff") escalated = true;
      }
    },
  });

  const aiClientConfig = getAiAwsClientConfig();
  const model = new BedrockModel({
    modelId: config.BEDROCK_MODEL_ID,
    region: aiClientConfig.region,
    ...(aiClientConfig.credentials
      ? {
          clientConfig: {
            region: aiClientConfig.region,
            credentials: aiClientConfig.credentials,
          },
        }
      : {}),
    maxTokens: 250,
    temperature: 0.3,
    stream: true,
    ...(getGuardrailConfig() ? { guardrailConfig: getGuardrailConfig() } : {}),
  });

  const historyMessages = messages.slice(0, -1).map((m) => ({
    type: "message",
    role: m.role,
    content: [{ type: "textBlock", text: m.text }],
  }));
  const latestUserText = messages[messages.length - 1]?.text || "";

  const agent = new Agent({
    model,
    systemPrompt,
    tools: strandsTools,
    messages: historyMessages,
    printer: false,
  });

  let sentenceBuffer = "";
  let fullText = "";

  for await (const event of agent.stream(latestUserText, { cancelSignal })) {
    if (
      event?.type === "modelStreamUpdateEvent" &&
      event.event?.type === "modelContentBlockDeltaEvent" &&
      event.event.delta?.type === "textDelta"
    ) {
      const delta = event.event.delta.text || "";
      fullText += delta;
      sentenceBuffer += delta;
      const split = splitCompleteSentences(sentenceBuffer);
      sentenceBuffer = split.remaining;
      for (const s of split.sentences) {
        await onSentence?.(s);
      }
    }
  }

  if (sentenceBuffer.trim()) {
    const trailing = sanitizeSpokenText(sentenceBuffer);
    if (trailing) await onSentence?.(trailing);
  }

  return {
    adapter: "strands",
    reply: sanitizeSpokenText(fullText),
    toolCalls,
    booking,
    escalated,
  };
}

/**
 * Fallback adapter using raw AWS SDK v3 Bedrock ConverseStreamCommand (+ Converse fallback).
 */
async function runConverseStreamAdapter({
  messages,
  plainTools,
  systemPrompt,
  onSentence,
  onToolStart,
  cancelSignal,
  bedrockClientFactory = createBedrockClient,
}) {
  const bedrock = bedrockClientFactory();
  const conversation = messages.map((m) => ({
    role: m.role,
    content: [{ text: m.text }],
  }));

  const toolCalls = [];
  let finalText = "";
  let booking = null;
  let escalated = false;
  const guardrailConfig = getGuardrailConfig();

  const executeToolByName = async (name, input) => {
    const fn = plainTools[name];
    if (!fn) return { error: `Unknown tool: ${name}` };
    return fn(input || {});
  };

  for (let step = 0; step < 5; step += 1) {
    if (cancelSignal?.aborted) break;

    const params = {
      modelId: config.BEDROCK_MODEL_ID,
      system: [{ text: systemPrompt }],
      messages: conversation,
      toolConfig: BEDROCK_TOOL_CONFIG,
      inferenceConfig: { maxTokens: 250, temperature: 0.3 },
      ...(guardrailConfig ? { guardrailConfig } : {}),
    };

    let respStream;
    try {
      respStream = await bedrock.send(new ConverseStreamCommand(params), {
        abortSignal: cancelSignal,
      });
    } catch (err) {
      const fallbackResp = await bedrock.send(new ConverseCommand(params), {
        abortSignal: cancelSignal,
      });
      const assistantContent = fallbackResp.output?.message?.content || [];
      conversation.push({ role: "assistant", content: assistantContent });
      const toolUses = assistantContent.filter((c) => c.toolUse);
      if (toolUses.length === 0) {
        finalText = sanitizeSpokenText(
          assistantContent
            .filter((c) => c.text)
            .map((c) => c.text)
            .join(" ")
        );
        if (finalText) await onSentence?.(finalText);
        break;
      }

      const toolResults = [];
      for (const block of toolUses) {
        const { toolUseId, name, input } = block.toolUse;
        await onToolStart?.(name);
        const result = await executeToolByName(name, input);
        toolCalls.push({ tool: name, input, result });
        if (name === "bookSlot" && result?.success) booking = result.booking;
        if (name === "escalateToStaff") escalated = true;
        toolResults.push({ toolResult: { toolUseId, content: [{ json: result }] } });
      }
      conversation.push({ role: "user", content: toolResults });
      continue;
    }

    const contentBlocks = [];
    const activeToolBuffers = new Map();
    let sentenceBuffer = "";
    let stepText = "";

    for await (const event of respStream.stream || []) {
      if (cancelSignal?.aborted) break;

      if (event.contentBlockStart?.start?.toolUse) {
        const idx = event.contentBlockStart.contentBlockIndex;
        const { toolUseId, name } = event.contentBlockStart.start.toolUse;
        activeToolBuffers.set(idx, { toolUseId, name, inputJson: "" });
        await onToolStart?.(name);
      } else if (event.contentBlockDelta?.delta?.text) {
        const deltaText = event.contentBlockDelta.delta.text;
        stepText += deltaText;
        sentenceBuffer += deltaText;
        const split = splitCompleteSentences(sentenceBuffer);
        sentenceBuffer = split.remaining;
        for (const s of split.sentences) {
          await onSentence?.(s);
        }
      } else if (event.contentBlockDelta?.delta?.toolUse) {
        const idx = event.contentBlockDelta.contentBlockIndex;
        const buf = activeToolBuffers.get(idx);
        if (buf) {
          buf.inputJson += event.contentBlockDelta.delta.toolUse.input || "";
        }
      } else if (event.contentBlockStop) {
        const idx = event.contentBlockStop.contentBlockIndex;
        const buf = activeToolBuffers.get(idx);
        if (buf) {
          let parsedInput = {};
          try {
            parsedInput = buf.inputJson ? JSON.parse(buf.inputJson) : {};
          } catch {
            parsedInput = {};
          }
          contentBlocks.push({
            toolUse: {
              toolUseId: buf.toolUseId,
              name: buf.name,
              input: parsedInput,
            },
          });
          activeToolBuffers.delete(idx);
        }
      }
    }

    if (stepText.trim()) {
      contentBlocks.unshift({ text: stepText });
    }
    if (sentenceBuffer.trim()) {
      const trailing = sanitizeSpokenText(sentenceBuffer);
      if (trailing) await onSentence?.(trailing);
    }

    conversation.push({ role: "assistant", content: contentBlocks });

    const toolUses = contentBlocks.filter((c) => c.toolUse);
    if (toolUses.length === 0) {
      finalText = sanitizeSpokenText(stepText);
      break;
    }

    const toolResults = [];
    for (const block of toolUses) {
      const { toolUseId, name, input } = block.toolUse;
      const result = await executeToolByName(name, input);
      toolCalls.push({ tool: name, input, result });
      if (name === "bookSlot" && result?.success) booking = result.booking;
      if (name === "escalateToStaff") escalated = true;
      toolResults.push({
        toolResult: {
          toolUseId,
          content: [{ json: result }],
        },
      });
    }
    conversation.push({ role: "user", content: toolResults });
  }

  return {
    adapter: "converse",
    reply:
      finalText ||
      "I am sorry, could you please repeat that so I can assist you properly?",
    toolCalls,
    booking,
    escalated,
  };
}

/**
 * Unified thin agent adapter (Phase 4):
 * Supports AGENT_MODE=strands|converse with automatic fallback to ConverseStream.
 */
export async function runAgent({
  messages,
  tools,
  systemPrompt,
  onSentence,
  onToolStart,
  cancelSignal,
  agentMode = config.AGENT_MODE,
  bedrockClientFactory,
}) {
  if (agentMode === "strands") {
    try {
      const res = await runStrandsAdapter({
        messages,
        plainTools: tools,
        systemPrompt,
        onSentence,
        onToolStart,
        cancelSignal,
      });
      if (res.reply) return res;
    } catch (err) {
      console.warn(
        "[agent] StrandsAdapter failed; falling back to ConverseStreamAdapter:",
        err?.message || err
      );
    }
  }

  return runConverseStreamAdapter({
    messages,
    plainTools: tools,
    systemPrompt,
    onSentence,
    onToolStart,
    cancelSignal,
    bedrockClientFactory,
  });
}
