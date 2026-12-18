import express from "express";
import cors from "cors";
import { config } from "./config/config.js";
import { errorHandler } from "./middlewares/error.middleware.js";
import chatRouter from "./routes/chat.routes.js";
import clinicRouter from "./routes/clinic.routes.js";
import voiceRouter from "./routes/voice.routes.js";

const app = express();

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  cors({
    origin: config.CORS_ORIGINS.length === 1 ? config.CORS_ORIGINS[0] : config.CORS_ORIGINS,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true,
  })
);

app.get("/", (_req, res) => {
  res.status(200).json({ message: "Server is running" });
});

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "aanya-backend",
    storageMode: config.STORAGE_MODE,
    aiProvider: config.AI_PROVIDER,
    agentMode: config.AGENT_MODE,
    region: config.AWS_REGION,
  });
});

app.use("/api/chat", chatRouter);
app.use("/api", voiceRouter);
app.use("/api", clinicRouter);

app.use(errorHandler);

export default app;
