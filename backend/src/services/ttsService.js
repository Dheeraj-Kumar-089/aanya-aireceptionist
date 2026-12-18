import { createPollyClient } from "../config/db.js";
import { SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { detectLanguage } from "./safetyTriage.js";

const MAX_CACHE_ENTRIES = 120;

export const PREBUILT_TEXTS = {
  filler_en: "One moment, let me check the doctor's schedule for you.",
  filler_hi: "एक पल रुकिए, मैं डॉक्टर का समय देख रही हूँ।",
  emergency_en:
    "Please do not wait for a clinic slot. Call 112, 108, or 08448025624 right away.",
  emergency_hi:
    "कृपया अपॉइंटमेंट का इंतज़ार न करें। तुरंत 112, 108 या 08448025624 पर कॉल करें।",
};

export function createTtsService({ pollyClientFactory = createPollyClient } = {}) {
  const cache = new Map();
  let pollyDisabled = false;

  function setCache(key, value) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
    cache.set(key, value);
  }

  async function synthesizeSpeech({ text, language } = {}) {
    const cleanText = String(text || "").trim();
    if (!cleanText) {
      return {
        audioBase64: null,
        contentType: "audio/mpeg",
        provider: "fallback",
        cached: false,
        ttsMs: 0,
        language: language || "en-IN",
      };
    }

    const resolvedLang =
      language && language !== "auto" ? language : detectLanguage(cleanText);
    const cacheKey = `${resolvedLang}:${cleanText}`;

    const started = performance.now();
    if (cache.has(cacheKey)) {
      return {
        audioBase64: cache.get(cacheKey),
        contentType: "audio/mpeg",
        provider: "polly",
        cached: true,
        ttsMs: Math.max(1, Math.round(performance.now() - started)),
        language: resolvedLang,
      };
    }

    if (pollyDisabled) {
      return {
        audioBase64: null,
        contentType: "audio/mpeg",
        provider: "fallback",
        cached: false,
        ttsMs: 0,
        language: resolvedLang,
      };
    }

    try {
      const polly = pollyClientFactory();
      const resp = await polly.send(
        new SynthesizeSpeechCommand({
          Text: cleanText,
          VoiceId: "Kajal",
          Engine: "neural",
          LanguageCode: resolvedLang === "hi-IN" ? "hi-IN" : "en-IN",
          OutputFormat: "mp3",
          SampleRate: "24000",
        })
      );

      const bytes = await resp.AudioStream.transformToByteArray();
      const audioBase64 = Buffer.from(bytes).toString("base64");
      setCache(cacheKey, audioBase64);

      return {
        audioBase64,
        contentType: "audio/mpeg",
        provider: "polly",
        cached: false,
        ttsMs: Math.max(1, Math.round(performance.now() - started)),
        language: resolvedLang,
      };
    } catch (err) {
      const msg = String(err?.name || err?.message || "");
      if (
        msg.includes("CredentialsProviderError") ||
        msg.includes("AccessDenied") ||
        msg.includes("UnrecognizedClient") ||
        msg.includes("InvalidSignature")
      ) {
        pollyDisabled = true;
        console.warn("[tts] Amazon Polly unavailable; using browser speech fallback:", msg);
      } else {
        console.warn("[tts] Polly synthesis error; falling back to browser TTS:", msg);
      }
      return {
        audioBase64: null,
        contentType: "audio/mpeg",
        provider: "fallback",
        cached: false,
        ttsMs: Math.max(1, Math.round(performance.now() - started)),
        language: resolvedLang,
      };
    }
  }

  async function getPrebuiltClip(clipKey) {
    const text = PREBUILT_TEXTS[clipKey];
    if (!text) return null;
    const lang = clipKey.endsWith("_hi") ? "hi-IN" : "en-IN";
    return synthesizeSpeech({ text, language: lang });
  }

  async function warmPrebuiltClips() {
    for (const key of Object.keys(PREBUILT_TEXTS)) {
      if (pollyDisabled) break;
      await getPrebuiltClip(key);
    }
  }

  return {
    synthesizeSpeech,
    getPrebuiltClip,
    warmPrebuiltClips,
  };
}
