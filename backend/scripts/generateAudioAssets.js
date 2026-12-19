import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { config } from "../src/config/config.js";
import { createPollyClient } from "../src/config/db.js";
import { PREBUILT_TEXTS } from "../src/services/ttsService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../assets/audio");

async function generateAll() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const polly = createPollyClient();

  for (const [key, text] of Object.entries(PREBUILT_TEXTS)) {
    const lang = key.endsWith("_hi") ? "hi-IN" : "en-IN";
    const resp = await polly.send(
      new SynthesizeSpeechCommand({
        Text: text,
        VoiceId: "Kajal",
        Engine: "neural",
        LanguageCode: lang,
        OutputFormat: "mp3",
        SampleRate: "24000",
      })
    );
    const bytes = await resp.AudioStream.transformToByteArray();
    const outPath = path.join(OUT_DIR, `${key}.mp3`);
    await fs.writeFile(outPath, Buffer.from(bytes));
    console.log(`[audio:generate] Saved ${outPath} (${bytes.length} bytes, ${lang})`);
  }

  console.log(
    "\nNext step: Upload backend/assets/audio/*.mp3 to your S3 bucket and set EMERGENCY_AUDIO_EN_URL, EMERGENCY_AUDIO_HI_URL, FILLER_AUDIO_EN_URL, FILLER_AUDIO_HI_URL in .env."
  );
}

generateAll().catch((err) => {
  console.error("[audio:generate] Failed:", err.name || err.message);
  process.exit(1);
});
