// backend/ai/index.js
const path = require("path");
const crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const { emergencyCheck } = require("./safety/emergencyCheck");
const { runMockAnaya } = require("./mockBedrock");
const { runBedrockAnaya } = require("./bedrockClient");

const router = express.Router();
const sessions = new Map();

function isMockMode() {
  return String(process.env.USE_MOCK_AI || "true").toLowerCase() !== "false";
}

router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mode: isMockMode() ? "mock" : "bedrock",
    region: process.env.AWS_REGION || "ap-south-1",
    modelId: process.env.BEDROCK_MODEL_ID || "apac.amazon.nova-lite-v1:0",
  });
});

router.post("/chat", async (req, res) => {
  try {
    const { sessionId, message } = req.body || {};

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Request body must include a non-empty 'message' string.",
      });
    }

    const cleanMessage = message.trim();
    const activeSessionId =
      typeof sessionId === "string" && sessionId.trim()
        ? sessionId.trim()
        : crypto.randomUUID();
    const history = sessions.get(activeSessionId) || [];

    const safety = emergencyCheck(cleanMessage);
    if (safety.emergency) {
      const updated = [
        ...history,
        { role: "user", content: [{ text: cleanMessage }] },
        { role: "assistant", content: [{ text: safety.reply }] },
      ];
      sessions.set(activeSessionId, updated);

      return res.json({
        sessionId: activeSessionId,
        reply: safety.reply,
        emergency: true,
        category: safety.category,
        severity: safety.severity,
        numbers: safety.numbers,
        toolUsed: null,
        slots: [],
        mode: "safety_guard",
      });
    }

    const aiResult = isMockMode()
      ? await runMockAnaya({ history, message: cleanMessage })
      : await runBedrockAnaya({ history, message: cleanMessage });

    sessions.set(activeSessionId, aiResult.updatedMessages);

    return res.json({
      sessionId: activeSessionId,
      reply: aiResult.reply,
      emergency: false,
      category: null,
      toolUsed: aiResult.toolUsed,
      slots: aiResult.slots,
      mode: aiResult.mode,
    });
  } catch (err) {
    console.error("POST /chat error:", err);
    return res.status(500).json({
      error: "Failed to process chat message.",
      details: err.message,
    });
  }
});

if (require.main === module) {
  const app = express();
  const PORT = Number(process.env.PORT) || 3001;

  app.use(cors());
  app.use(express.json());
  app.use("/", router);

  app.listen(PORT, () => {
    console.log(
      `Anaya AI server running on http://localhost:${PORT} (mode: ${
        isMockMode() ? "MOCK" : "BEDROCK"
      })`
    );
  });
}

module.exports = { router };