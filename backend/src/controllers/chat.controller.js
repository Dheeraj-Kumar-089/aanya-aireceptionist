import { aiService, ttsService } from "../services/clinicRuntime.js";

export async function handleChat(req, res, next) {
  try {
    const { sessionId, message, language, includeAudio } = req.body;
    const response = await aiService.processChat({
      sessionId,
      message,
      language,
    });

    if (includeAudio) {
      const tts = await ttsService.synthesizeSpeech({
        text: response.reply,
        language: response.language,
      });
      return res.status(200).json({
        ...response,
        ttsProvider: tts.provider,
        audioBase64: tts.audioBase64,
        audioContentType: tts.contentType,
        telemetry: {
          ...response.telemetry,
          ttsMs: tts.ttsMs,
        },
      });
    }

    return res.status(200).json(response);
  } catch (err) {
    return next(err);
  }
}
