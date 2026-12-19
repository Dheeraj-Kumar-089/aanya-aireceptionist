import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { config } from "../config/config.js";
import { createPollyClient } from "../config/db.js";
import { detectLanguage } from "./safetyTriage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_AUDIO_DIR = path.resolve(__dirname, "../../assets/audio");
const MAX_CACHE_ENTRIES = 120;

export const PREBUILT_TEXTS = {
  filler_en: "One moment, let me check the doctor's schedule for you.",
  filler_hi: "एक पल रुकिए, मैं डॉक्टर का समय देख रही हूँ।",
  emergency_en:
    "This sounds like a medical emergency. Please call 112 or 108 immediately.",
  emergency_hi:
    "यह एक मेडिकल इमरजेंसी हो सकती है। कृपया तुरंत 112 या 108 पर कॉल करें।",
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
        pollyMs: 0,
        language: language || "en-IN",
      };
    }

    const resolvedLang =
      language && language !== "auto" ? language : detectLanguage(cleanText);
    const cacheKey = `${resolvedLang}:${cleanText}`;

    const started = performance.now();
    if (cache.has(cacheKey)) {
      const ms = Math.max(1, Math.round(performance.now() - started));
      return {
        audioBase64: cache.get(cacheKey),
        contentType: "audio/mpeg",
        provider: "polly",
        cached: true,
        ttsMs: ms,
        pollyMs: ms,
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
        pollyMs: 0,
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

      const ms = Math.max(1, Math.round(performance.now() - started));
      return {
        audioBase64,
        contentType: "audio/mpeg",
        provider: "polly",
        cached: false,
        ttsMs: ms,
        pollyMs: ms,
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
      const ms = Math.max(1, Math.round(performance.now() - started));
      return {
        audioBase64: null,
        contentType: "audio/mpeg",
        provider: "fallback",
        cached: false,
        ttsMs: ms,
        pollyMs: ms,
        language: resolvedLang,
      };
    }
  }

  async function getPrebuiltClip(clipKey) {
    const text = PREBUILT_TEXTS[clipKey];
    if (!text) return null;
    const lang = clipKey.endsWith("_hi") ? "hi-IN" : "en-IN";
    const audioUrl = config.AUDIO_URLS?.[clipKey] || null;

    // 1. Check local pre-generated MP3 file (from npm run audio:generate)
    try {
      const fileBuf = await fs.readFile(path.join(ASSETS_AUDIO_DIR, `${clipKey}.mp3`));
      return {
        audioBase64: fileBuf.toString("base64"),
        audioUrl,
        contentType: "audio/mpeg",
        provider: "prebuilt-file",
        cached: true,
        ttsMs: 1,
        pollyMs: 1,
        language: lang,
      };
    } catch {
      // Local file not pre-generated; continue to Polly or URL
    }

    const res = await synthesizeSpeech({ text, language: lang });
    return {
      ...res,
      audioUrl,
    };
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
