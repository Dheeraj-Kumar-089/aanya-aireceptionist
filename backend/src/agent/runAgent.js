import { ConverseCommand, ConverseStreamCommand } from "@aws-sdk/client-bedrock-runtime";
import { Agent, BedrockModel } from "@strands-agents/sdk";
import { config } from "../config/config.js";
import { createBedrockClient, getAiAwsClientConfig } from "../config/db.js";
import { BEDROCK_TOOL_CONFIG, buildStrandsTools } from "../tools/clinicTools.js";

const THINKING_BLOCK_REGEX = /<(thinking|reasoning|thought)\b[^>]*>[\s\S]*?<\/\1>/gi;
const UNCLOSED_THINKING_REGEX = /<(thinking|reasoning|thought)\b[^>]*>[\s\S]*$/gi;
const STRAY_THINKING_TAG_REGEX = /<\/?(thinking|reasoning|thought)\b[^>]*>/gi;

export function sanitizeSpokenText(text = "") {
  return String(text || "")
    .replace(THINKING_BLOCK_REGEX, " ")
    .replace(UNCLOSED_THINKING_REGEX, " ")
    .replace(STRAY_THINKING_TAG_REGEX, " ")
    // Strip leaked internal slot IDs / ISO timestamps (e.g. DOC-PRIYA#2026-12-21T10:30:00+05:30)
    .replace(/(?:स्लॉट\s*आईडी|slot\s*id)\s*[:\-]?\s*[^\s,;।]+/gi, " ")
    .replace(/\bDOC-[A-Z]+[#-]?\d{4}-\d{2}-\d{2}T[\d:+-]*/gi, " ")
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?\b/g, " ")
    .replace(/\*\*/g, "")
    .replace(/[`#]/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s+([,.;!?।])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const OPEN_TAGS = ["<thinking", "<reasoning", "<thought"];
const CLOSE_TAGS = ["</thinking>", "</reasoning>", "</thought>"];

function findTrailingTagPrefixLength(str, candidates) {
  const lower = str.toLowerCase();
  const maxCheck = Math.min(lower.length, 15);
  for (let len = maxCheck; len >= 1; len -= 1) {
    const suffix = lower.slice(-len);
    if (candidates.some((tag) => tag.startsWith(suffix))) {
      return len;
    }
  }
  return 0;
}

/**
 * Stateful streaming filter that drops <thinking>...</thinking> (and <reasoning>/<thought>)
 * spans before text reaches sentence splitting or Polly TTS.
 */
export function createThinkingTagFilter() {
  let buffer = "";
  let insideTag = null;

  function processChunk(delta = "") {
    if (!delta) return "";
    buffer += String(delta);
    let output = "";

    while (buffer.length > 0) {
      if (insideTag) {
        const closeTag = `</${insideTag}>`;
        const lower = buffer.toLowerCase();
        const closeIdx = lower.indexOf(closeTag);
        if (closeIdx !== -1) {
          buffer = buffer.slice(closeIdx + closeTag.length);
          insideTag = null;
          continue;
        }
        const keepLen = findTrailingTagPrefixLength(buffer, [closeTag]);
        buffer = keepLen > 0 ? buffer.slice(buffer.length - keepLen) : "";
        break;
      }

      const lower = buffer.toLowerCase();
      let earliestIdx = -1;
      let earliestTag = null;

      for (const prefix of OPEN_TAGS) {
        const idx = lower.indexOf(prefix);
        if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
          const after = lower[idx + prefix.length];
          if (after === ">" || after === " " || after === "\n" || after === "\t") {
            earliestIdx = idx;
            earliestTag = prefix.slice(1);
          }
        }
      }

      if (earliestIdx !== -1) {
        output += buffer.slice(0, earliestIdx);
        const tagEndIdx = buffer.indexOf(">", earliestIdx);
        if (tagEndIdx !== -1) {
          buffer = buffer.slice(tagEndIdx + 1);
          insideTag = earliestTag;
          continue;
        }
        buffer = buffer.slice(earliestIdx);
        break;
      }

      const holdLen = findTrailingTagPrefixLength(buffer, [
        ...OPEN_TAGS.map((t) => `${t}>`),
        ...CLOSE_TAGS,
      ]);
      if (holdLen > 0) {
        output += buffer.slice(0, buffer.length - holdLen);
        buffer = buffer.slice(buffer.length - holdLen);
        break;
      }

      output += buffer;
      buffer = "";
    }

    return output.replace(STRAY_THINKING_TAG_REGEX, "");
  }

  function flush() {
    if (insideTag) {
      buffer = "";
      return "";
    }
    const remaining = buffer;
    buffer = "";
    return remaining
      .replace(UNCLOSED_THINKING_REGEX, "")
      .replace(STRAY_THINKING_TAG_REGEX, "");
  }

  return { processChunk, flush };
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
  let cancelledBooking = null;
  let rescheduledBooking = null;
  let escalated = false;

  const strandsTools = buildStrandsTools(plainTools, {
    onToolCall: async ({ phase, name, input, result }) => {
      if (phase === "start") {
        await onToolStart?.(name);
      } else if (phase === "end") {
        toolCalls.push({ tool: name, input, result });
        if (name === "bookSlot" && result?.success) booking = result.booking;
        if (name === "cancelBooking" && result?.success) cancelledBooking = result.booking;
        if (name === "rescheduleBooking" && result?.success) rescheduledBooking = result.booking;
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
    maxTokens: 320,
    temperature: 0.25,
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
  const thinkingFilter = createThinkingTagFilter();

  for await (const event of agent.stream(latestUserText, { cancelSignal })) {
    if (
      event?.type === "modelStreamUpdateEvent" &&
      event.event?.type === "modelContentBlockDeltaEvent" &&
      event.event.delta?.type === "textDelta"
    ) {
      const rawDelta = event.event.delta.text || "";
      const delta = thinkingFilter.processChunk(rawDelta);
      if (!delta) continue;
      fullText += delta;
      sentenceBuffer += delta;
      const split = splitCompleteSentences(sentenceBuffer);
      sentenceBuffer = split.remaining;
      for (const s of split.sentences) {
        await onSentence?.(s);
      }
    }
  }

  const filterTail = thinkingFilter.flush();
  if (filterTail) {
    fullText += filterTail;
    sentenceBuffer += filterTail;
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
    cancelledBooking,
    rescheduledBooking,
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
  let cancelledBooking = null;
  let rescheduledBooking = null;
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
      inferenceConfig: { maxTokens: 320, temperature: 0.25 },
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
        if (name === "cancelBooking" && result?.success) cancelledBooking = result.booking;
        if (name === "rescheduleBooking" && result?.success) rescheduledBooking = result.booking;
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
    const thinkingFilter = createThinkingTagFilter();

    for await (const event of respStream.stream || []) {
      if (cancelSignal?.aborted) break;

      if (event.contentBlockStart?.start?.toolUse) {
        const idx = event.contentBlockStart.contentBlockIndex;
        const { toolUseId, name } = event.contentBlockStart.start.toolUse;
        activeToolBuffers.set(idx, { toolUseId, name, inputJson: "" });
        await onToolStart?.(name);
      } else if (event.contentBlockDelta?.delta?.text) {
        const deltaText = thinkingFilter.processChunk(
          event.contentBlockDelta.delta.text
        );
        if (!deltaText) continue;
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

    const filterTail = thinkingFilter.flush();
    if (filterTail) {
      stepText += filterTail;
      sentenceBuffer += filterTail;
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
      if (name === "cancelBooking" && result?.success) cancelledBooking = result.booking;
      if (name === "rescheduleBooking" && result?.success) rescheduledBooking = result.booking;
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
    cancelledBooking,
    rescheduledBooking,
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
