import { ttsService, voiceService } from "../services/clinicRuntime.js";

export async function handleVoiceUpload(req, res, next) {
  try {
    let audioBuffer = null;
    let sessionId = req.query.sessionId || req.headers["x-session-id"];
    let language = req.query.language || req.headers["x-voice-language"] || "auto";
    let transcriptOverride = null;

    if (Buffer.isBuffer(req.body)) {
      audioBuffer = req.body;
    } else if (req.body && typeof req.body === "object") {
      sessionId = req.body.sessionId || sessionId;
      language = req.body.language || language;
      transcriptOverride = req.body.transcriptOverride || req.body.transcript || null;
      if (req.body.audioBase64) {
        audioBuffer = Buffer.from(req.body.audioBase64, "base64");
      }
    }

    const result = await voiceService.processVoiceTurn({
      sessionId,
      audioBuffer,
      transcriptOverride,
      language,
    });

    if (!result.success && result.sttUnavailable) {
      return res.status(200).json(result);
    }
    if (!result.success) {
      return res.status(400).json(result);
    }

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function handleSynthesizeTts(req, res, next) {
  try {
    const { text, language } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({
        success: false,
        message: "Validation error: text is required.",
      });
    }
    const tts = await ttsService.synthesizeSpeech({ text, language });
    return res.status(200).json({ success: true, ...tts });
  } catch (err) {
    return next(err);
  }
}

export async function handleGetPrebuiltClip(req, res, next) {
  try {
    const { clipKey } = req.params;
    const clip = await ttsService.getPrebuiltClip(clipKey);
    if (!clip) {
      return res.status(404).json({ success: false, message: "Clip not found." });
    }
    return res.status(200).json({ success: true, clipKey, ...clip });
  } catch (err) {
    return next(err);
  }
}
