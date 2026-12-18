import http from "node:http";
import { WebSocketServer } from "ws";
import app from "./src/app.js";
import { config } from "./src/config/config.js";
import connectDB from "./src/config/db.js";
import { ttsService, voiceService } from "./src/services/clinicRuntime.js";

await connectDB();

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws/voice" });

wss.on("connection", (ws, req) => {
  voiceService.handleWebSocketConnection(ws, req);
});

ttsService.warmPrebuiltClips().catch(() => {});

server.listen(config.PORT, () => {
  console.log(
    `Aanya backend listening on http://localhost:${config.PORT} (storage=${config.STORAGE_MODE}, ai=${config.AI_PROVIDER}, ws=/ws/voice)`
  );
});
