import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryDao } from "../src/dao/clinic.dao.js";
import { createClinicService } from "../src/services/clinicService.js";
import { eventBus } from "../src/services/eventBus.js";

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
  assert.match(second.error, /already booked/i);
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
