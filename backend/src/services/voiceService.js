import { randomUUID } from "node:crypto";
import { StartStreamTranscriptionCommand } from "@aws-sdk/client-transcribe-streaming";
import { createTranscribeClient } from "../config/db.js";
import {
  EMERGENCY_CONTACTS,
  detectLanguage,
  detectRedFlags,
  safetyGuard,
} from "./safetyTriage.js";
import { eventBus } from "./eventBus.js";
import { notifySnsEmergency } from "./tier2Hooks.js";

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
  async function transcribeAudioBuffer(audioBuffer, { language = "en-IN" } = {}) {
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

    const finalText = finalParts.join(" ").trim();
    if ((!language || language === "auto") && detectedLanguage !== "hi-IN") {
      if (detectLanguage(finalText) === "hi-IN") {
        detectedLanguage = "hi-IN";
      }
    }

    return {
      text: finalText,
      language: detectedLanguage,
      sttMs: Math.max(1, Math.round(performance.now() - started)),
      provider: "transcribe-streaming",
    };
  }

  async function processVoiceTurn({
    sessionId,
    audioBuffer,
    transcriptOverride,
    language = "en-IN",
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
        pollyMs: tts.pollyMs ?? tts.ttsMs,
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
    let activeAbort = new AbortController();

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

    function resolveTurnLanguage(modeLang, transcribeLang, text = "") {
      if (modeLang === "hi-IN") return "hi-IN";
      if (modeLang === "en-IN") return "en-IN";
      if (transcribeLang === "hi-IN" || detectLanguage(text) === "hi-IN") {
        return "hi-IN";
      }
      return "en-IN";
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
              const langGuess = resolveTurnLanguage(language, detectedLang, text);
              sendJson({ type: "partial", text, language: langGuess });
              sendJson({ type: "transcript_partial", text, language: langGuess });
              eventBus.emitEvent("transcript_partial", {
                callId: sessionId,
                text,
                language: langGuess,
              });

              // Deterministic safetyGuard BEFORE agent on partial transcript
              const guard = safetyGuard(text, langGuess);
              if (guard.triggered) {
                interrupted = true;
                turnResolved = true;
                activeAbort.abort();
                endInput();

                const triage = detectRedFlags(text, langGuess);
                const sttMs = Math.max(1, Math.round(performance.now() - streamStartedAt));
                const interruptStart = performance.now();
                const escalation = await clinicService.escalateEmergency({
                  callId: sessionId,
                  symptoms: text,
                  reason: `Mid-sentence interrupt (${guard.category}: ${guard.matchedTerm})`,
                  matchedTerm: guard.matchedTerm,
                  category: guard.category,
                  language: langGuess,
                  timings: { sttMs, agentMs: 0, pollyMs: 0 },
                });

                void notifySnsEmergency(escalation.log);
                eventBus.emitEvent("emergency_alert", escalation.log);
                eventBus.emitEvent("call_ended", {
                  callId: sessionId,
                  outcome: "EMERGENCY",
                });

                const clipKey =
                  langGuess === "hi-IN" ? "emergency_hi" : "emergency_en";
                const clip = await ttsService.getPrebuiltClip(clipKey);
                const pollyMs = Math.max(1, Math.round(performance.now() - interruptStart));

                sendJson({
                  type: "interrupt_emergency",
                  sessionId,
                  transcript: text,
                  language: langGuess,
                  reply: guard.reply,
                  escalated: true,
                  emergencyContacts: EMERGENCY_CONTACTS,
                  audioBase64: clip?.audioBase64 || null,
                  audioUrl: clip?.audioUrl || null,
                  audioContentType: "audio/mpeg",
                  toolCalls: [{ tool: "escalateToStaff", result: escalation }],
                  safetyCheck: {
                    status: "emergency",
                    triggered: true,
                    category: guard.category,
                    matchedTerm: guard.matchedTerm,
                    matchedTriggers: triage.matchedTriggers,
                  },
                  telemetry: {
                    sttMs,
                    agentMs: 0,
                    llmMs: 0,
                    ttsMs: pollyMs,
                    pollyMs,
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
          const turnLanguage = resolveTurnLanguage(
            language,
            detectedLang,
            fullTranscript
          );
          const sttMs = Math.max(1, Math.round(performance.now() - streamStartedAt));
          sendJson({
            type: "transcript",
            text: fullTranscript,
            language: turnLanguage,
            sttMs,
          });
          sendJson({
            type: "transcript_final",
            text: fullTranscript,
            language: turnLanguage,
            sttMs,
          });

          let totalPollyMs = 0;
          const chatResult = await aiService.processChat({
            sessionId,
            message: fullTranscript,
            language: turnLanguage,
            sttMs,
            cancelSignal: activeAbort.signal,
            onToolStart: async () => {
              const activeLang = resolveTurnLanguage(
                language,
                turnLanguage,
                fullTranscript
              );
              const clipKey = activeLang === "hi-IN" ? "filler_hi" : "filler_en";
              const filler = await ttsService.getPrebuiltClip(clipKey);
              if (filler?.audioBase64 || filler?.audioUrl) {
                sendJson({
                  type: "filler",
                  language: activeLang,
                  audioBase64: filler.audioBase64 || null,
                  audioUrl: filler.audioUrl || null,
                  audioContentType: "audio/mpeg",
                });
              }
            },
            onSentence: async (sentence) => {
              const ttsLang = resolveTurnLanguage(
                language,
                turnLanguage,
                sentence
              );
              const chunkTts = await ttsService.synthesizeSpeech({
                text: sentence,
                language: ttsLang,
              });
              totalPollyMs += chunkTts.pollyMs ?? chunkTts.ttsMs ?? 0;
              if (chunkTts.audioBase64) {
                sendJson({
                  type: "audio_chunk",
                  text: sentence,
                  language: ttsLang,
                  audioBase64: chunkTts.audioBase64,
                  audioContentType: chunkTts.contentType,
                });
              }
            },
          });

          const tts = await ttsService.synthesizeSpeech({
            text: chatResult.reply,
            language: chatResult.language || turnLanguage,
          });
          const pollyMs = totalPollyMs || tts.pollyMs || tts.ttsMs;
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
              ttsMs: pollyMs,
              pollyMs,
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
        } else if (msg.type === "set_language" && msg.language) {
          language = msg.language;
          sendJson({ type: "language_updated", sessionId, language });
        } else if (msg.type === "stop") {
          endInput();
        } else if (msg.type === "text_turn" && msg.text) {
          turnResolved = true;
        }
      } catch {
        if (wsMode === "echo") {
          sendJson({
            type: "echo",
            message: data.toString("utf8"),
            sessionId,
            timestamp: new Date().toISOString(),
          });
        }
      }
    });

    ws.on("close", async () => {
      closed = true;
      activeAbort.abort();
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
