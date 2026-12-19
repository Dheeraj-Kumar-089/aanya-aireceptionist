// backend/ai/bedrockClient.js
const fs = require("fs");
const path = require("path");
const {
  BedrockRuntimeClient,
  ConverseCommand,
} = require("@aws-sdk/client-bedrock-runtime");
const {
  checkAvailability,
  checkAvailabilityToolSpec,
} = require("./tools/checkAvailability");

const PROMPT_PATH = path.join(__dirname, "prompts/system_prompt.txt");
const MAX_TOOL_TURNS = 3;

const TOOL_SPECS = [checkAvailabilityToolSpec];
const TOOL_HANDLERS = {
  check_availability: checkAvailability,
};

let cachedClient = null;
let cachedRegion = null;

function getBedrockClient() {
  const region = process.env.AWS_REGION || "ap-south-1";
  if (!cachedClient || cachedRegion !== region) {
    cachedClient = new BedrockRuntimeClient({ region });
    cachedRegion = region;
  }
  return cachedClient;
}

function getISTContext() {
  const now = new Date();
  const tz = "Asia/Kolkata";

  return {
    date: new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(now),
    time: new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(now),
    day: new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      weekday: "long",
    }).format(now),
  };
}

function buildSystemPrompt() {
  const template = fs.readFileSync(PROMPT_PATH, "utf8");
  const { date, time, day } = getISTContext();

  return template
    .replaceAll("{{CURRENT_DATE}}", date)
    .replaceAll("{{CURRENT_TIME}}", time)
    .replaceAll("{{CURRENT_DAY}}", day);
}

function extractText(contentBlocks = []) {
  return contentBlocks
    .filter((block) => typeof block.text === "string")
    .map((block) => block.text)
    .join(" ")
    .trim();
}

async function runBedrockAnaya({ history = [], message }) {
  const client = getBedrockClient();
  const modelId = process.env.BEDROCK_MODEL_ID || "apac.amazon.nova-lite-v1:0";
  const systemPrompt = buildSystemPrompt();

  const workingMessages = [
    ...history,
    { role: "user", content: [{ text: message }] },
  ];

  let toolUsed = null;
  let toolInput = null;
  let slots = [];

  for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
    const command = new ConverseCommand({
      modelId,
      system: [{ text: systemPrompt }],
      messages: workingMessages,
      toolConfig: { tools: TOOL_SPECS },
      inferenceConfig: {
        maxTokens: 250,
        temperature: 0.4,
      },
    });

    const response = await client.send(command);
    const assistantMessage = response.output?.message;

    if (!assistantMessage || !Array.isArray(assistantMessage.content)) {
      throw new Error("Bedrock returned an empty or unexpected message payload.");
    }

    workingMessages.push(assistantMessage);

    if (response.stopReason !== "tool_use") {
      const reply =
        extractText(assistantMessage.content) ||
        "Could you please repeat that? I'm here to help book an appointment or answer clinic questions.";

      return {
        reply,
        toolUsed,
        toolInput,
        slots,
        updatedMessages: workingMessages,
        mode: "bedrock",
      };
    }

    const toolUseBlocks = assistantMessage.content.filter((block) => block.toolUse);
    if (toolUseBlocks.length === 0) {
      return {
        reply:
          extractText(assistantMessage.content) ||
          "Let me check that for you—could you share your preferred date and symptoms?",
        toolUsed,
        toolInput,
        slots,
        updatedMessages: workingMessages,
        mode: "bedrock",
      };
    }

    const toolResultBlocks = [];

    for (const block of toolUseBlocks) {
      const { toolUseId, name, input } = block.toolUse;
      const handler = TOOL_HANDLERS[name];

      if (!handler) {
        toolResultBlocks.push({
          toolResult: {
            toolUseId,
            content: [{ json: { error: `Unknown tool: ${name}` } }],
            status: "error",
          },
        });
        continue;
      }

      try {
        const result = await handler(input || {});
        toolUsed = name;
        toolInput = input || {};
        if (name === "check_availability") {
          slots = result.availableSlots || [];
        }

        toolResultBlocks.push({
          toolResult: {
            toolUseId,
            content: [{ json: result }],
            status: "success",
          },
        });
      } catch (err) {
        toolResultBlocks.push({
          toolResult: {
            toolUseId,
            content: [{ json: { error: err.message } }],
            status: "error",
          },
        });
      }
    }

    workingMessages.push({
      role: "user",
      content: toolResultBlocks,
    });
  }

  return {
    reply:
      "I had trouble completing that lookup right now. Could you try again or call our reception desk at 011-0000-0000?",
    toolUsed,
    toolInput,
    slots,
    updatedMessages: workingMessages,
    mode: "bedrock",
  };
}

module.exports = { runBedrockAnaya };