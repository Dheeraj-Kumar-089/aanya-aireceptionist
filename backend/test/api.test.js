import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

// Ensure tests always run hermetically in memory + mock mode
process.env.PORT = "0";
process.env.AWS_REGION = process.env.AWS_REGION || "ap-south-1";
process.env.STORAGE_MODE = "memory";
process.env.AI_PROVIDER = "mock";
process.env.BEDROCK_MODEL_ID =
  process.env.BEDROCK_MODEL_ID || "anthropic.claude-3-5-sonnet-20241022-v2:0";

const { default: app } = await import("../src/app.js");

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test("HTTP API supports English & Hindi booking flows, emergency triage, and SSE events", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Health check
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, "ok");

  // 2. Subscribe to SSE /api/events and verify snapshot + live booking push
  const controller = new AbortController();
  t.after(() => controller.abort());
  const sseRes = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
  assert.equal(sseRes.status, 200);
  assert.match(sseRes.headers.get("content-type") || "", /text\/event-stream/);

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  const firstChunk = await reader.read();
  const snapshotText = decoder.decode(firstChunk.value);
  assert.match(snapshotText, /event: snapshot/);

  // 3. English Ramesh booking flow via /api/chat
  const turn1 = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "Hi, I'm Ramesh, 68 years old. I have fever and cough for 2 days.",
    }),
  }).then((r) => r.json());

  assert.ok(turn1.sessionId);
  assert.equal(turn1.safetyCheck.status, "clear");
  assert.equal(turn1.escalated, false);
  assert.equal(turn1.language, "en-IN");

  const turn2 = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: turn1.sessionId,
      message: "Yes, book the first slot please.",
    }),
  }).then((r) => r.json());

  assert.ok(turn2.booking, "Expected confirmed booking on turn 2");
  assert.equal(turn2.booking.patientName, "Ramesh");
  assert.ok(turn2.booking.doctorBrief);

  // Verify SSE pushed booking:created
  let sseBuffer = "";
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline && !sseBuffer.includes("event: booking:created")) {
    const chunk = await reader.read();
    if (chunk.done) break;
    sseBuffer += decoder.decode(chunk.value);
  }
  assert.match(sseBuffer, /event: booking:created/);

  // 4. Hindi Ramesh booking flow via /api/chat
  const hiTurn1 = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "नमस्ते, मेरा नाम रमेश है, उम्र 68 साल। मुझे दो दिन से बुखार और खांसी है।",
    }),
  }).then((r) => r.json());

  assert.equal(hiTurn1.language, "hi-IN");
  assert.equal(hiTurn1.escalated, false);
  assert.equal(hiTurn1.safetyCheck.status, "clear");

  const hiTurn2 = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: hiTurn1.sessionId,
      message: "हाँ पहला स्लॉट बुक कर दो",
    }),
  }).then((r) => r.json());

  assert.ok(hiTurn2.booking, "Expected confirmed booking for Hindi flow");
  assert.equal(hiTurn2.language, "hi-IN");

  // 5. Hindi emergency flow via /api/chat
  const emergencyTurn = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "मुझे अचानक सीने में दर्द और सांस लेने में तकलीफ हो रही है",
    }),
  }).then((r) => r.json());

  assert.equal(emergencyTurn.escalated, true);
  assert.equal(emergencyTurn.safetyCheck.status, "emergency");
  assert.equal(emergencyTurn.language, "hi-IN");
  assert.ok(emergencyTurn.emergencyContacts.nationalEmergency === "112");

  // 6. Voice HTTP endpoint with transcriptOverride
  const voiceTurn = await fetch(`${baseUrl}/api/voice`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transcriptOverride: "No chest pain, just mild fever",
    }),
  }).then((r) => r.json());

  assert.equal(voiceTurn.success, true);
  assert.equal(voiceTurn.escalated, false);
  assert.equal(voiceTurn.safetyCheck.status, "clear");
});
