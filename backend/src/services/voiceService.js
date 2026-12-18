import { randomUUID } from "node:crypto";
import { StartStreamTranscriptionCommand } from "@aws-sdk/client-transcribe-streaming";
import { createTranscribeClient } from "../config/db.js";
import { EMERGENCY_CONTACTS, detectLanguage, detectRedFlags } from "./safetyTriage.js";

/**
 * Strips a standard 44-byte RIFF/WAV header if present so raw 16 kHz PCM
 * can be streamed straight to Amazon Transcribe Streaming.
 */
export function extractPcmFromAudioBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return Buffer.alloc(0);
  if (
    buffer.length > 44 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WAVE"
  ) {
    // Locate "data" subchunk safely
    const dataIndex = buffer.indexOf(Buffer.from("data", "ascii"), 12);
    if (dataIndex !== -1 && dataIndex + 8 <= buffer.length) {
      return buffer.subarray(dataIndex + 8);
    }
    return buffer.subarray(44);
  }
  return buffer;
}

async function* pcmBufferToChunks(pcmBuffer, chunkSize = 4096) {
  for (let offset = 0; offset < pcmBuffer.length; offset += chunkSize) {
    yield {
      AudioEvent: {
        AudioChunk: pcmBuffer.subarray(offset, offset + chunkSize),
      },
    };
  }
}

export function createVoiceService({
  clinicService,
  aiService,
  ttsService,
  transcribeClientFactory = createTranscribeClient,
}) {
  async function transcribeAudioBuffer(audioBuffer, { language = "auto" } = {}) {
    const pcm = extractPcmFromAudioBuffer(audioBuffer);
    if (pcm.length === 0) {
      return { text: "", language: "en-IN", sttMs: 0, provider: "empty" };
    }

    const started = performance.now();
    const client = transcribeClientFactory();

    const params = {
      MediaSampleRateHertz: 16000,
      MediaEncoding: "pcm",
      AudioStream: pcmBufferToChunks(pcm),
    };

    if (language && language !== "auto") {
      params.LanguageCode = language === "hi-IN" ? "hi-IN" : "en-IN";
    } else {
      params.IdentifyLanguage = true;
      params.LanguageOptions = "en-IN,hi-IN";
      params.PreferredLanguage = "en-IN";
    }

    const resp = await client.send(new StartStreamTranscriptionCommand(params));
    const finalParts = [];
    let detectedLanguage = language === "hi-IN" ? "hi-IN" : "en-IN";

    for await (const event of resp.TranscriptResultStream || []) {
      const results = event.TranscriptEvent?.Transcript?.Results || [];
      for (const result of results) {
        if (result.LanguageCode) {
          detectedLanguage = result.LanguageCode;
        }
        const transcript = result.Alternatives?.[0]?.Transcript || "";
        if (!result.IsPartial && transcript.trim()) {
          finalParts.push(transcript.trim());
        }
      }
    }

    return {
      text: finalParts.join(" ").trim(),
      language: detectedLanguage,
      sttMs: Math.max(1, Math.round(performance.now() - started)),
      provider: "transcribe-streaming",
    };
  }

  async function processVoiceTurn({
    sessionId,
    audioBuffer,
    transcriptOverride,
    language = "auto",
  }) {
    const sid = sessionId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    let transcript = String(transcriptOverride || "").trim();
    let detectedLang = language;
    let sttMs = 0;
    let sttProvider = "transcript";

    if (!transcript && audioBuffer && audioBuffer.length > 0) {
      try {
        const stt = await transcribeAudioBuffer(audioBuffer, { language });
        transcript = stt.text;
        detectedLang = stt.language;
        sttMs = stt.sttMs;
        sttProvider = stt.provider;
      } catch (err) {
        return {
          success: false,
          sttUnavailable: true,
          message:
            "Amazon Transcribe Streaming requires active AWS credentials. Use browser speech or text input fallback.",
          reason: err?.name || err?.message || "Transcribe error",
          sessionId: sid,
        };
      }
    }

    if (!transcript) {
      return {
        success: false,
        message: "No speech detected in audio.",
        sessionId: sid,
      };
    }

    const chatResult = await aiService.processChat({
      sessionId: sid,
      message: transcript,
      language: detectedLang,
      sttMs,
    });

    const tts = await ttsService.synthesizeSpeech({
      text: chatResult.reply,
      language: chatResult.language,
    });

    return {
      success: true,
      transcript,
      sttProvider,
      ttsProvider: tts.provider,
      audioBase64: tts.audioBase64,
      audioContentType: tts.contentType,
      ...chatResult,
      telemetry: {
        ...chatResult.telemetry,
        sttMs,
        ttsMs: tts.ttsMs,
      },
    };
  }

  function handleWebSocketConnection(ws, req) {
    const reqUrl = new URL(req.url, "http://localhost");
    const initialSessionId =
      reqUrl.searchParams.get("sessionId") ||
      `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const wsMode = reqUrl.searchParams.get("mode") || "voice";
    let sessionId = initialSessionId;
    let language = reqUrl.searchParams.get("language") || "auto";
    let closed = false;
    let interrupted = false;
    let turnResolved = false;
    let hasUserAudio = false;
    let streamStartedAt = performance.now();

    const audioQueue = [];
    let notifyQueue = null;
    let inputEnded = false;

    function pushAudio(chunk) {
      hasUserAudio = true;
      audioQueue.push(chunk);
      if (notifyQueue) {
        const resolve = notifyQueue;
        notifyQueue = null;
        resolve();
      }
    }

    function endInput() {
      inputEnded = true;
      if (notifyQueue) {
        const resolve = notifyQueue;
        notifyQueue = null;
        resolve();
      }
    }

    function sendJson(payload) {
      if (!closed && ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    }

    async function* audioAsyncStream() {
      while (!closed && !interrupted) {
        if (audioQueue.length > 0) {
          const chunk = audioQueue.shift();
          yield { AudioEvent: { AudioChunk: chunk } };
          continue;
        }
        if (inputEnded) break;
        await new Promise((resolve) => {
          notifyQueue = resolve;
        });
      }
    }

    async function startTranscribeSession() {
      streamStartedAt = performance.now();
      const client = transcribeClientFactory();
      const params = {
        MediaSampleRateHertz: 16000,
        MediaEncoding: "pcm",
        AudioStream: audioAsyncStream(),
      };

      if (language && language !== "auto") {
        params.LanguageCode = language === "hi-IN" ? "hi-IN" : "en-IN";
      } else {
        params.IdentifyLanguage = true;
        params.LanguageOptions = "en-IN,hi-IN";
        params.PreferredLanguage = "en-IN";
      }

      try {
        const resp = await client.send(new StartStreamTranscriptionCommand(params));
        const finalParts = [];
        let detectedLang = language === "hi-IN" ? "hi-IN" : "en-IN";

        for await (const event of resp.TranscriptResultStream || []) {
          if (closed || interrupted) break;
          const results = event.TranscriptEvent?.Transcript?.Results || [];

          for (const result of results) {
            if (result.LanguageCode) detectedLang = result.LanguageCode;
            const text = result.Alternatives?.[0]?.Transcript || "";
            if (!text.trim()) continue;

            if (result.IsPartial) {
              const langGuess =
                language === "auto" ? detectLanguage(text) : detectedLang;
              sendJson({ type: "partial", text, language: langGuess });

              // Mid-sentence deterministic emergency interrupt (<100ms)
              const triage = detectRedFlags(text, langGuess);
              if (triage.isEmergency) {
                interrupted = true;
                turnResolved = true;
                endInput();

                const interruptStart = performance.now();
                const escalation = await clinicService.escalateEmergency({
                  callId: sessionId,
                  symptoms: text,
                  reason: `Mid-sentence interrupt (${triage.matchedTriggers.join(", ")})`,
                  language: langGuess,
                });

                const clipKey =
                  langGuess === "hi-IN" ? "emergency_hi" : "emergency_en";
                const clip = await ttsService.getPrebuiltClip(clipKey);

                sendJson({
                  type: "interrupt_emergency",
                  sessionId,
                  transcript: text,
                  language: langGuess,
                  reply: triage.reply,
                  escalated: true,
                  emergencyContacts: EMERGENCY_CONTACTS,
                  audioBase64: clip?.audioBase64 || null,
                  audioContentType: "audio/mpeg",
                  toolCalls: [{ tool: "escalate_emergency", result: escalation }],
                  safetyCheck: {
                    status: "emergency",
                    category: triage.category,
                    matchedTriggers: triage.matchedTriggers,
                  },
                  telemetry: {
                    sttMs: Math.max(1, Math.round(performance.now() - streamStartedAt)),
                    llmMs: 0,
                    ttsMs: Math.max(1, Math.round(performance.now() - interruptStart)),
                  },
                });
                break;
              }
            } else {
              finalParts.push(text.trim());
            }
          }
        }

        if (!closed && !interrupted && finalParts.length > 0) {
          const fullTranscript = finalParts.join(" ").trim();
          const sttMs = Math.max(1, Math.round(performance.now() - streamStartedAt));
          sendJson({
            type: "transcript",
            text: fullTranscript,
            language: detectedLang,
            sttMs,
          });

          const chatResult = await aiService.processChat({
            sessionId,
            message: fullTranscript,
            language: language === "auto" ? detectLanguage(fullTranscript) : detectedLang,
            sttMs,
            onToolStart: async () => {
              const clipKey =
                detectedLang === "hi-IN" ? "filler_hi" : "filler_en";
              const filler = await ttsService.getPrebuiltClip(clipKey);
              if (filler?.audioBase64) {
                sendJson({
                  type: "filler",
                  audioBase64: filler.audioBase64,
                  audioContentType: "audio/mpeg",
                });
              }
            },
          });

          const tts = await ttsService.synthesizeSpeech({
            text: chatResult.reply,
            language: chatResult.language,
          });
          turnResolved = true;

          sendJson({
            type: "response",
            transcript: fullTranscript,
            ...chatResult,
            ttsProvider: tts.provider,
            audioBase64: tts.audioBase64,
            audioContentType: tts.contentType,
            telemetry: {
              ...chatResult.telemetry,
              sttMs,
              ttsMs: tts.ttsMs,
            },
          });
        }
      } catch (err) {
        if (!closed && !interrupted) {
          sendJson({
            type: "stt_unavailable",
            fallback: "wav_or_speech_recognition",
            reason: err?.name || err?.message || "Transcribe stream unavailable",
          });
        }
      }
    }

    let transcribePromise = null;

    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        if (wsMode === "echo") {
          sendJson({
            type: "echo_binary",
            bytes: Buffer.byteLength(data),
            timestamp: new Date().toISOString(),
          });
          return;
        }
        if (!transcribePromise) {
          transcribePromise = startTranscribeSession();
        }
        pushAudio(Buffer.from(data));
        return;
      }

      try {
        const msg = JSON.parse(data.toString("utf8"));
        if (msg.type === "echo" || msg.type === "ping") {
          sendJson({
            type: "echo",
            message: msg.message ?? "pong",
            sessionId,
            timestamp: new Date().toISOString(),
          });
          return;
        }
        if (msg.type === "start") {
          if (msg.sessionId) sessionId = msg.sessionId;
          if (msg.language) language = msg.language;
          if (wsMode !== "echo" && !transcribePromise) {
            transcribePromise = startTranscribeSession();
          }
          sendJson({ type: "ready", sessionId, language, mode: wsMode });
        } else if (msg.type === "stop") {
          endInput();
        } else if (msg.type === "text_turn" && msg.text) {
          turnResolved = true;
        }
      } catch {
        // Ignore malformed control frame
      }
    });

    ws.on("close", async () => {
      closed = true;
      endInput();
      if (hasUserAudio && !turnResolved) {
        await clinicService.markCallDisconnected({
          callId: sessionId,
          reason: "Voice caller disconnected mid-turn before response completed",
        });
      }
    });

    sendJson({ type: "connected", sessionId, language });
  }

  return {
    transcribeAudioBuffer,
    processVoiceTurn,
    handleWebSocketConnection,
  };
}
