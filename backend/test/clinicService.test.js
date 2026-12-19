import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryDao } from "../src/dao/clinic.dao.js";
import { createClinicService } from "../src/services/clinicService.js";
import { eventBus } from "../src/services/eventBus.js";
import { getTableDefinitions } from "../src/models/tableSchemas.js";

test("tableSchemas defines 5 tables with Slots GSIs and CallLogs GSI", () => {
  const defs = getTableDefinitions();
  assert.equal(defs.length, 5);
  const slots = defs.find((d) => d.TableName.endsWith("Slots"));
  assert.equal(slots.KeySchema[0].AttributeName, "slotId");
  assert.deepEqual(
    slots.GlobalSecondaryIndexes.map((g) => g.IndexName),
    ["doctorId-startTime-index", "department-startTime-index"]
  );
  const callLogs = defs.find((d) => d.TableName.endsWith("CallLogs"));
  assert.equal(callLogs.GlobalSecondaryIndexes[0].IndexName, "outcome-startedAt-index");
});

test("bookDemoAppointment prevents double-booking across 20 parallel requests", async () => {
  const service = createClinicService(createMemoryDao());
  const slots = await service.listSlots({ doctorId: "DOC-NEERAJ" });
  const targetSlot = slots.find((s) => s.status === "AVAILABLE");
  assert.ok(targetSlot);

  const attempts = await Promise.all(
    Array.from({ length: 20 }, (_, idx) =>
      service.bookDemoAppointment({
        slotId: targetSlot.slotId,
        patientName: `Demo Caller ${idx + 1}`,
        phone: `98000000${String(idx).padStart(2, "0")}`,
        symptomsSummary: "Wheezing",
      })
    )
  );

  const successes = attempts.filter((r) => r.success);
  const conflicts = attempts.filter((r) => !r.success && r.error === "slot taken");
  assert.equal(successes.length, 1);
  assert.equal(conflicts.length, 19);
});

test("checkAvailability handles Sunday closed and routes symptoms to right doctor with 2-slot cap", async () => {
  const service = createClinicService(createMemoryDao());

  // 2026-12-20 is a Sunday
  const sundayRes = await service.checkAvailability({ date: "2026-12-20" });
  assert.equal(sundayRes.success, true);
  assert.equal(sundayRes.clinicClosed, true);
  assert.equal(sundayRes.nextOpenDate, "2026-12-21");
  assert.equal(sundayRes.availableSlots.length, 0);

  // Use a known Monday-Saturday date present in seed (today if not Sun, else tomorrow)
  const now = new Date();
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const m = Object.fromEntries(todayParts.map((p) => [p.type, p.value]));
  const todayIso = `${m.year}-${m.month}-${m.day}`;
  const isSunToday = new Date(`${todayIso}T12:00:00Z`).getUTCDay() === 0;
  const checkDate = isSunToday ? "tomorrow" : "today";

  const feverRes = await service.checkAvailability({
    date: checkDate,
    symptom: "fever and viral cold",
  });
  assert.equal(feverRes.success, true);
  assert.equal(feverRes.doctors.length, 1);
  assert.equal(feverRes.doctors[0].doctorId, "DOC-AMBUJ");
  assert.ok(feverRes.availableSlots.length <= 2 && feverRes.availableSlots.length > 0);

  const pulmRes = await service.checkAvailability({
    date: checkDate,
    symptom: "wheezing and copd chronic cough",
  });
  assert.equal(pulmRes.success, true);
  assert.equal(pulmRes.doctors.length, 1);
  assert.equal(pulmRes.doctors[0].doctorId, "DOC-NEERAJ");
  assert.ok(pulmRes.availableSlots.length <= 2 && pulmRes.availableSlots.length > 0);

  const invalidDateRes = await service.checkAvailability({ date: "2026-02-31" });
  assert.equal(invalidDateRes.success, false);
});

test("bookAppointment enforces atomic slot locking against double-booking and builds doctorBrief", async () => {
  const service = createClinicService(createMemoryDao());
  const slots = await service.listSlots({ doctorId: "DOC-AMBUJ" });
  const openSlot = slots.find((s) => s.status === "AVAILABLE");
  assert.ok(openSlot, "Expected an available slot for DOC-AMBUJ");

  const first = await service.bookAppointment({
    patientName: "Ramesh Kumar",
    age: 68,
    phone: "9811122233",
    doctorId: openSlot.doctorId,
    slotTime: openSlot.slotTime,
    symptoms: "Fever and cough for 2 days",
  });
  assert.equal(first.success, true);
  assert.equal(first.booking.status, "CONFIRMED");
  assert.ok(first.booking.doctorBrief.includes("Ramesh Kumar (68y)"));
  assert.ok(first.booking.doctorBrief.includes("Dr. Ambuj Garg"));

  const second = await service.bookAppointment({
    patientName: "Another Patient",
    age: 50,
    phone: "9899988877",
    doctorId: openSlot.doctorId,
    slotTime: openSlot.slotTime,
    symptoms: "Cold",
  });
  assert.equal(second.success, false);
  assert.match(second.error, /slot taken/i);
});

test("disconnect watchdog raises callback alert on mid-call drop and resolves on acknowledgement", async () => {
  const service = createClinicService(createMemoryDao());
  const events = [];
  const unsub = eventBus.subscribe((evt) => events.push(evt));

  service.upsertActiveCall({
    callId: "CALL-DROP-1",
    callerName: "Ramesh",
    language: "hi-IN",
    status: "ACTIVE",
    lastUtterance: "Mujhe bukhar hai",
    stage: "slot_selection",
  });

  const dropRes = await service.markCallDisconnected({
    callId: "CALL-DROP-1",
    reason: "Network dropped during slot selection",
  });
  assert.equal(dropRes.callbackNeeded, true);
  assert.ok(events.some((e) => e.type === "call:disconnected"));

  const dashBefore = await service.getDashboardData();
  assert.equal(dashBefore.callbackAlerts.length, 1);

  const ack = await service.acknowledgeCallback("CALL-DROP-1");
  assert.equal(ack.success, true);

  const dashAfter = await service.getDashboardData();
  assert.equal(dashAfter.callbackAlerts.length, 0);
  unsub();
});

test("createPlainClinicTools wraps findSlots, bookSlot, escalateToStaff, and getWinterAdvisory", async () => {
  const { createPlainClinicTools } = await import("../src/tools/clinicTools.js");
  const service = createClinicService(createMemoryDao());
  const sessionCtx = { callId: "CALL-TOOL-1", language: "en-IN" };
  const tools = createPlainClinicTools(service, sessionCtx);

  const adv = await tools.getWinterAdvisory();
  assert.equal(adv.success, true);
  assert.ok(adv.advisories.length >= 3);

  const slotsRes = await tools.findSlots({ symptom: "wheezing and copd", date: "tomorrow" });
  assert.equal(slotsRes.success, true);
  if (!slotsRes.clinicClosed && slotsRes.availableSlots.length > 0) {
    assert.equal(slotsRes.availableSlots[0].department, "Pulmonology");
    const bookRes = await tools.bookSlot({
      slotId: slotsRes.availableSlots[0].slotId,
      patientName: "Tool Tester",
      phone: "9812345678",
    });
    assert.equal(bookRes.success, true);
    const conflict = await tools.bookSlot({
      slotId: slotsRes.availableSlots[0].slotId,
      patientName: "Tool Tester 2",
    });
    assert.equal(conflict.success, false);
    assert.equal(conflict.slotTaken, true);
  }
});

test("getAiAwsClientConfig uses default credentials when AI_AWS_* is unset and scoped credentials when set", async () => {
  const { getAiAwsClientConfig } = await import("../src/config/db.js");

  const defaultCfg = getAiAwsClientConfig({
    AWS_REGION: "ap-south-1",
    AI_AWS_REGION: "",
    AI_AWS_ACCESS_KEY_ID: "",
    AI_AWS_SECRET_ACCESS_KEY: "",
    AI_AWS_SESSION_TOKEN: "",
  });
  assert.deepEqual(defaultCfg, { region: "ap-south-1" });
  assert.equal("credentials" in defaultCfg, false);

  const scopedCfg = getAiAwsClientConfig({
    AWS_REGION: "ap-south-1",
    AI_AWS_REGION: "us-east-1",
    AI_AWS_ACCESS_KEY_ID: "AKIATESTKEY",
    AI_AWS_SECRET_ACCESS_KEY: "secretTestKey",
    AI_AWS_SESSION_TOKEN: "sessionToken123",
  });
  assert.deepEqual(scopedCfg, {
    region: "us-east-1",
    credentials: {
      accessKeyId: "AKIATESTKEY",
      secretAccessKey: "secretTestKey",
      sessionToken: "sessionToken123",
    },
  });
});
