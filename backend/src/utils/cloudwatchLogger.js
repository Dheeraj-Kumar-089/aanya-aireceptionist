// backend/src/utils/cloudwatchLogger.js
import {
  CloudWatchClient,
  PutMetricDataCommand,
} from "@aws-sdk/client-cloudwatch";

const NAMESPACE = process.env.CLOUDWATCH_NAMESPACE || "Aanya/VoiceReceptionist";
const AWS_REGION = (process.env.AWS_REGION || "ap-south-1").trim();
const ENVIRONMENT = (process.env.NODE_ENV || "development").trim();

let cachedClient = null;

function shouldPublishMetrics() {
  if (process.env.ENABLE_CLOUDWATCH_METRICS === "true") return true;
  if (process.env.ENABLE_CLOUDWATCH_METRICS === "false") return false;
  return ENVIRONMENT === "production";
}

function getCloudWatchClient() {
  if (!cachedClient) {
    cachedClient = new CloudWatchClient({ region: AWS_REGION });
  }
  return cachedClient;
}

function emitJsonLog(level, event, fields = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: "aanya-backend",
    env: ENVIRONMENT,
    event,
    ...fields,
  };
  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else {
    console.log(line);
  }
  return entry;
}

export function logCallStart({ callId, sessionId, language = "en-IN", channel = "ws" }) {
  return emitJsonLog("info", "call_start", { callId, sessionId, language, channel });
}

export function logCallEnd({ callId, sessionId, outcome, language = "en-IN", durationMs }) {
  return emitJsonLog("info", "call_end", { callId, sessionId, outcome, language, durationMs });
}

export function logSafetyGuard({
  callId,
  sessionId,
  category,
  matchedTerm,
  language = "en-IN",
  source = "partial_or_final",
}) {
  return emitJsonLog("warn", "safety_guard_triggered", {
    callId,
    sessionId,
    category,
    matchedTerm,
    language,
    source,
  });
}

export function logToolCall({
  callId,
  sessionId,
  toolName,
  input,
  resultSummary,
  durationMs,
  ok = true,
  error,
}) {
  return emitJsonLog(ok ? "info" : "error", "tool_call", {
    callId,
    sessionId,
    toolName,
    input,
    resultSummary,
    durationMs,
    ok,
    ...(error ? { error: String(error?.message || error) } : {}),
  });
}

export async function recordLatencyMetrics({
  sttMs,
  agentMs,
  pollyMs,
  language = "en-IN",
}) {
  const candidates = [
    ["sttMs", sttMs],
    ["agentMs", agentMs],
    ["pollyMs", pollyMs],
  ].filter(([, val]) => typeof val === "number" && Number.isFinite(val) && val >= 0);

  emitJsonLog("info", "voice_latency", {
    language,
    sttMs: typeof sttMs === "number" ? Math.round(sttMs) : null,
    agentMs: typeof agentMs === "number" ? Math.round(agentMs) : null,
    pollyMs: typeof pollyMs === "number" ? Math.round(pollyMs) : null,
  });

  if (candidates.length === 0 || !shouldPublishMetrics()) {
    return { published: false, count: 0 };
  }

  const now = new Date();
  const dimensions = [
    { Name: "Environment", Value: ENVIRONMENT },
    { Name: "Language", Value: String(language) },
  ];

  const metricData = candidates.map(([metricName, value]) => ({
    MetricName: metricName,
    Value: value,
    Unit: "Milliseconds",
    Dimensions: dimensions,
    Timestamp: now,
  }));

  try {
    await getCloudWatchClient().send(
      new PutMetricDataCommand({
        Namespace: NAMESPACE,
        MetricData: metricData,
      })
    );
    return { published: true, count: metricData.length };
  } catch (err) {
    emitJsonLog("error", "cloudwatch_metric_error", {
      error: String(err?.message || err),
    });
    return { published: false, count: 0, error: err };
  }
}