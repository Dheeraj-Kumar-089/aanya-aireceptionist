import path from "node:path";
import { pathToFileURL } from "node:url";
import { DescribeTableCommand } from "@aws-sdk/client-dynamodb";
import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { StartStreamTranscriptionCommand } from "@aws-sdk/client-transcribe-streaming";
import { config } from "../src/config/config.js";
import {
  createBedrockClient,
  createDynamoClients,
  createPollyClient,
  createTranscribeClient,
} from "../src/config/db.js";

function formatErrorHint(err) {
  const msg = String(err?.name || err?.message || err);
  if (msg.includes("CredentialsProviderError") || msg.includes("Could not load credentials")) {
    return "No AWS credentials found. Run `aws configure` or attach an IAM role.";
  }
  if (msg.includes("ResourceNotFoundException")) {
    return "Table missing. Run `npm run db:init` and `npm run db:seed`.";
  }
  if (msg.includes("AccessDenied")) {
    return `IAM permission missing (${msg}). Grant DynamoDB, Bedrock, Polly, and Transcribe permissions.`;
  }
  if (msg.includes("ValidationException") || msg.includes("not supported")) {
    return `Model/voice/language not supported in ${config.AWS_REGION}: ${msg}`;
  }
  return msg;
}

async function* silentPcmStream() {
  const silence = Buffer.alloc(6400); // 0.2s of 16 kHz 16-bit mono silence
  yield { AudioEvent: { AudioChunk: silence.subarray(0, 3200) } };
  yield { AudioEvent: { AudioChunk: silence.subarray(3200) } };
}

export async function runAwsPreflightChecks() {
  const results = [];
  const { rawClient } = createDynamoClients();

  const expectedTables = [
    { name: config.tables.doctors, gsis: [] },
    {
      name: config.tables.slots,
      gsis: ["doctorId-startTime-index", "department-startTime-index"],
    },
    { name: config.tables.bookings, gsis: ["date-createdAt-index"] },
    { name: config.tables.callLogs, gsis: ["outcome-startedAt-index"] },
    { name: config.tables.advisories, gsis: [] },
  ];

  // 1. DynamoDB tables + GSIs
  try {
    for (const tbl of expectedTables) {
      const desc = await rawClient.send(
        new DescribeTableCommand({ TableName: tbl.name })
      );
      const actualGsis = (desc.Table?.GlobalSecondaryIndexes || []).map(
        (g) => g.IndexName
      );
      const missingGsis = tbl.gsis.filter((g) => !actualGsis.includes(g));
      if (missingGsis.length > 0) {
        results.push({
          service: `DynamoDB (${tbl.name})`,
          ok: false,
          detail: `Missing GSIs: ${missingGsis.join(", ")}. Recreate table with updated schema.`,
        });
      } else {
        results.push({
          service: `DynamoDB (${tbl.name})`,
          ok: true,
          detail: `Active (${desc.Table?.TableStatus})`,
        });
      }
    }
  } catch (err) {
    results.push({
      service: "DynamoDB",
      ok: false,
      detail: formatErrorHint(err),
    });
  } finally {
    rawClient.destroy();
  }

  // 2. Amazon Bedrock
  try {
    const bedrock = createBedrockClient();
    await bedrock.send(
      new ConverseCommand({
        modelId: config.BEDROCK_MODEL_ID,
        messages: [{ role: "user", content: [{ text: "Reply OK" }] }],
        inferenceConfig: { maxTokens: 5, temperature: 0 },
      })
    );
    results.push({
      service: `Bedrock (${config.BEDROCK_MODEL_ID})`,
      ok: true,
      detail: `Reachable in ${config.AWS_REGION}`,
    });
  } catch (err) {
    results.push({
      service: `Bedrock (${config.BEDROCK_MODEL_ID})`,
      ok: false,
      detail: formatErrorHint(err),
    });
  }

  // 3. Amazon Polly (Kajal Neural, en-IN + hi-IN)
  for (const lang of ["en-IN", "hi-IN"]) {
    try {
      const polly = createPollyClient();
      const resp = await polly.send(
        new SynthesizeSpeechCommand({
          Text: lang === "hi-IN" ? "नमस्ते" : "Hello",
          VoiceId: "Kajal",
          Engine: "neural",
          LanguageCode: lang,
          OutputFormat: "mp3",
        })
      );
      const bytes = await resp.AudioStream.transformToByteArray();
      results.push({
        service: `Polly Kajal Neural (${lang})`,
        ok: bytes.length > 0,
        detail: `${bytes.length} bytes MP3 in ${config.AWS_REGION}`,
      });
    } catch (err) {
      results.push({
        service: `Polly Kajal Neural (${lang})`,
        ok: false,
        detail: formatErrorHint(err),
      });
    }
  }

  // 4. Amazon Transcribe Streaming (en-IN + hi-IN)
  for (const lang of ["en-IN", "hi-IN"]) {
    try {
      const transcribe = createTranscribeClient();
      const resp = await transcribe.send(
        new StartStreamTranscriptionCommand({
          LanguageCode: lang,
          MediaSampleRateHertz: 16000,
          MediaEncoding: "pcm",
          AudioStream: silentPcmStream(),
        })
      );
      for await (const _evt of resp.TranscriptResultStream || []) {
        // Drain stream
      }
      results.push({
        service: `Transcribe Streaming (${lang})`,
        ok: true,
        detail: `Stream verified in ${config.AWS_REGION}`,
      });
    } catch (err) {
      results.push({
        service: `Transcribe Streaming (${lang})`,
        ok: false,
        detail: formatErrorHint(err),
      });
    }
  }

  return results;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  console.log(
    `[aws:check] Checking AWS services in region=${config.AWS_REGION}, endpoint=${
      config.DYNAMODB_ENDPOINT || "AWS"
    }, prefix=${config.TABLE_PREFIX}`
  );
  const results = await runAwsPreflightChecks();
  let allPassed = true;
  for (const r of results) {
    const icon = r.ok ? "PASS" : "FAIL";
    if (!r.ok) allPassed = false;
    console.log(`  [${icon}] ${r.service}: ${r.detail}`);
  }
  process.exit(allPassed ? 0 : 1);
}
