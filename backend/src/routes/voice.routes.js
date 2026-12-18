import express from "express";
import {
  handleGetPrebuiltClip,
  handleSynthesizeTts,
  handleVoiceUpload,
} from "../controllers/voice.controller.js";

const router = express.Router();

router.post(
  "/voice",
  express.raw({
    type: ["audio/*", "application/octet-stream"],
    limit: "10mb",
  }),
  handleVoiceUpload
);

router.post("/tts", handleSynthesizeTts);
router.get("/tts/clip/:clipKey", handleGetPrebuiltClip);

export default router;
