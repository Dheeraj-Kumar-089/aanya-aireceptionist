import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket, { WebSocketServer } from "ws";

// Ensure tests always run hermetically in memory + mock mode
process.env.PORT = "0";
process.env.AWS_REGION = process.env.AWS_REGION || "ap-south-1";
process.env.STORAGE_MODE = "memory";
process.env.AI_PROVIDER = "mock";
process.env.AGENT_MODE = "converse";
process.env.BEDROCK_MODEL_ID =
  process.env.BEDROCK_MODEL_ID || "apac.amazon.nova-lite-v1:0";

const { default: app } = await import("../src/app.js");
const { voiceService } = await import("../src/services/clinicRuntime.js");

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    const wss = new WebSocketServer({ server, path: "/ws/voice" });
    wss.on("connection", (ws, req) => {
      voiceService.handleWebSocketConnection(ws, req);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        wss,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        wsBaseUrl: `ws://127.0.0.1:${addr.port}`,
      });
    });
  });
}

test("Phase 1 skeleton: /health, /api/bookings, /api/demo/book, /api/alerts/:id/ack, and /ws/voice echo", async (t) => {
  const { server, wss, baseUrl, wsBaseUrl } = await startServer();
  t.after(() => {
    wss.close();
    server.close();
  });

  // 1. Health + bookings
  const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
  assert.equal(health.status, "ok");
  assert.equal(health.agentMode, "converse");

  const bookingsList = await fetch(`${baseUrl}/api/bookings`).then((r) => r.json());
  assert.equal(bookingsList.success, true);
  assert.ok(bookingsList.bookings.length >= 1);

  // 2. Atomic demo booking + double-booking conflict (409)
  const slotsRes = await fetch(`${baseUrl}/api/slots?doctorId=DOC-PRIYA`).then((r) =>
    r.json()
  );
  const openSlot = slotsRes.slots.find((s) => s.status === "AVAILABLE");
  assert.ok(openSlot);

  const demoBook1 = await fetch(`${baseUrl}/api/demo/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slotId: openSlot.slotId,
      patientName: "Phase1 Demo Patient",
    }),
  });
  assert.equal(demoBook1.status, 201);
  const demoBody1 = await demoBook1.json();
  assert.equal(demoBody1.booking.demo, true);

  const demoBook2 = await fetch(`${baseUrl}/api/demo/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slotId: openSlot.slotId,
      patientName: "Duplicate Patient",
    }),
  });
  assert.equal(demoBook2.status, 409);

  // 3. WebSocket /ws/voice?mode=echo proof (JSON + plain text ping)
  const echoReply = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws/voice?mode=echo`);
    const replies = [];
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "echo", message: "hello-phase1" }));
      ws.send("aanya-echo-ping");
    });
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString("utf8"));
      if (msg.type === "echo") {
        replies.push(msg);
        if (replies.length === 2) {
          ws.close();
          resolve(replies);
        }
      }
    });
    ws.on("error", reject);
  });
  assert.equal(echoReply[0].type, "echo");
  assert.equal(echoReply[0].message, "hello-phase1");
  assert.equal(echoReply[1].type, "echo");
  assert.equal(echoReply[1].message, "aanya-echo-ping");
});

test("HTTP API supports English & Hindi booking flows, emergency triage, alert ack, and SSE events", async (t) => {
  const { server, wss, baseUrl } = await startServer();
  t.after(() => {
    wss.close();
    server.close();
  });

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

  if (/closed on Sundays/i.test(turn1.reply)) {
    const mondaySlots = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: turn1.sessionId,
        message: "Yes, please check Monday slots.",
      }),
    }).then((r) => r.json());
    assert.match(mondaySlots.reply, /openings|slot/i);
  }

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

  if (/रविवार को ओपीडी बंद/.test(hiTurn1.reply)) {
    const mondayHindi = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: hiTurn1.sessionId,
        message: "हाँ कल का स्लॉट देख लीजिए",
      }),
    }).then((r) => r.json());
    assert.equal(mondayHindi.language, "hi-IN");
  }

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

  const ackRes = await fetch(
    `${baseUrl}/api/alerts/${encodeURIComponent(emergencyTurn.sessionId)}/ack`,
    { method: "POST" }
  );
  assert.equal(ackRes.status, 200);
  const ackBody = await ackRes.json();
  assert.equal(ackBody.alert.acknowledged, true);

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
  assert.equal(typeof voiceTurn.telemetry.agentMs, "number");
  assert.equal(typeof voiceTurn.telemetry.pollyMs, "number");

  // 7. CallLogs lifecycle: verify BOOKED and EMERGENCY outcomes are persisted system-side
  const logsRes = await fetch(`${baseUrl}/api/call-logs`).then((r) => r.json());
  assert.ok(logsRes.callLogs.some((c) => c.outcome === "BOOKED"));
  assert.ok(logsRes.callLogs.some((c) => c.outcome === "EMERGENCY"));

  // 8. Internal reminder webhook emits SSE event cleanly
  const remRes = await fetch(`${baseUrl}/api/reminders/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookingId: "AANYA-TEST", message: "Reminder 30m before" }),
  });
  assert.equal(remRes.status, 200);
});

test("Agent strips <thinking> tags from streamed sentences and final spoken replies", async () => {
  const { createThinkingTagFilter, runAgent, sanitizeSpokenText } = await import(
    "../src/agent/runAgent.js"
  );

  // Unit check on chunk-split thinking blocks
  const filter = createThinkingTagFilter();
  const chunks = [
    "<thin",
    "king>I need the caller phone number.",
    " Should ask politely.</thin",
    "king> Can you please share your phone number?",
  ];
  let out = chunks.map((c) => filter.processChunk(c)).join("") + filter.flush();
  assert.equal(out.trim(), "Can you please share your phone number?");

  assert.equal(
    sanitizeSpokenText(
      "<thinking>Internal reasoning.</thinking> Hello! <thought>extra</thought> How are you?"
    ),
    "Hello! How are you?"
  );

  // Mocked Bedrock ConverseStream emitting <thinking>...</thinking> before reply
  const streamedSentences = [];
  const fakeBedrock = () => ({
    async send() {
      return {
        stream: (async function* () {
          yield {
            contentBlockDelta: {
              delta: {
                text: "<thinking>I need caller phone number. Let me ask.</thinking> ",
              },
            },
          };
          yield {
            contentBlockDelta: {
              delta: { text: "Please share your 10-digit phone number." },
            },
          };
        })(),
      };
    },
  });

  const res = await runAgent({
    messages: [{ role: "user", text: "Book an appointment" }],
    tools: {},
    systemPrompt: "You are Aanya.",
    agentMode: "converse",
    bedrockClientFactory: fakeBedrock,
    onSentence: (s) => streamedSentences.push(s),
  });

  assert.equal(streamedSentences.length, 1);
  assert.equal(streamedSentences[0], "Please share your 10-digit phone number.");
  assert.equal(res.reply, "Please share your 10-digit phone number.");
  assert.equal(res.reply.includes("thinking"), false);
});

test("Mid-conversation Hindi toggle & stale IN_PROGRESS call cleanup work cleanly", async (t) => {
  const { buildAanyaSystemPrompt } = await import("../src/services/aanyaPrompt.js");
  assert.match(
    buildAanyaSystemPrompt("hi-IN"),
    /ACTIVE CALLER LANGUAGE: Hindi \(hi-IN\)/
  );

  const { server, wss, baseUrl } = await startServer();
  t.after(() => {
    wss.close();
    server.close();
  });

  // Start in auto/English, then switch mid-call to hi-IN
  const t1 = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language: "auto",
      message: "Hello, I want to check doctor availability",
    }),
  }).then((r) => r.json());
  assert.equal(t1.language, "en-IN");

  const t2 = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: t1.sessionId,
      language: "hi-IN",
      message: "Please tell me in Hindi",
    }),
  }).then((r) => r.json());
  assert.equal(t2.language, "hi-IN");
  assert.match(t2.reply, /[\u0900-\u097F]/);

  // Start another IN_PROGRESS call and verify cleanup-stale clears activeCalls + IN_PROGRESS log
  const stale = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language: "auto",
      message: "the law.",
    }),
  }).then((r) => r.json());

  const dashBefore = await fetch(`${baseUrl}/api/dashboard`).then((r) => r.json());
  assert.ok(dashBefore.activeCalls.some((c) => c.callId === stale.sessionId));

  const cleanupRes = await fetch(`${baseUrl}/api/calls/cleanup-stale`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ maxAgeMinutes: 0 }),
  }).then((r) => r.json());
  assert.equal(cleanupRes.success, true);
  assert.ok(cleanupRes.clearedLogs >= 1);

  const dashAfter = await fetch(`${baseUrl}/api/dashboard`).then((r) => r.json());
  assert.equal(dashAfter.activeCalls.length, 0);
  assert.equal(
    dashAfter.callLogs.some((c) => c.outcome === "IN_PROGRESS"),
    false
  );
});
