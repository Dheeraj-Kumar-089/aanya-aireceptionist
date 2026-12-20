import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import app from "../src/app.js";
import { createMemoryDao } from "../src/dao/clinic.dao.js";
import { createClinicService } from "../src/services/clinicService.js";
import { createPlainClinicTools } from "../src/tools/clinicTools.js";

test("clinicService supports atomic cancel, slot release, reschedule swap, and conflict alternatives", async () => {
  const dao = createMemoryDao();
  const clinic = createClinicService(dao);

  const avail = await clinic.checkAvailability({
    doctorId: "DOC-AMBUJ",
    date: "2026-12-21",
  });
  assert.ok(avail.availableSlots.length >= 2);
  const [slotA, slotB] = avail.availableSlots;

  // Book slot A
  const booked = await clinic.bookAppointment({
    slotId: slotA.slotId,
    patientName: "Meera Nair",
    phone: "9876543210",
    symptomsSummary: "Seasonal fever",
    language: "en-IN",
  });
  assert.equal(booked.success, true);
  const bookingId = booked.booking.bookingId;

  // Lookup by hyphenated phone
  const found = await clinic.findBookings({ phone: "987-654-3210" });
  assert.equal(found.length, 1);
  assert.equal(found[0].bookingId, bookingId);

  // Same-slot reschedule must be rejected cleanly
  const sameSlot = await clinic.rescheduleAppointment({
    bookingId,
    newSlotId: slotA.slotId,
  });
  assert.equal(sameSlot.success, false);
  assert.equal(sameSlot.sameSlot, true);

  // Reschedule slot A -> slot B atomically
  const moved = await clinic.rescheduleAppointment({
    bookingId,
    newSlotId: slotB.slotId,
    reason: "Caller prefers later time",
  });
  assert.equal(moved.success, true);
  assert.equal(moved.oldSlotId, slotA.slotId);
  assert.equal(moved.newSlotId, slotB.slotId);
  assert.equal(moved.booking.slotId, slotB.slotId);
  assert.ok(moved.booking.rescheduledAt);

  // Verify old slot A is AVAILABLE again and new slot B is BOOKED
  const afterMove = await clinic.listSlots({
    doctorId: "DOC-AMBUJ",
    date: "2026-12-21",
  });
  assert.equal(
    afterMove.find((s) => s.slotId === slotA.slotId).status,
    "AVAILABLE"
  );
  assert.equal(
    afterMove.find((s) => s.slotId === slotB.slotId).status,
    "BOOKED"
  );

  // Another patient books slot A; trying to move Meera back to A returns alternatives
  const second = await clinic.bookAppointment({
    slotId: slotA.slotId,
    patientName: "Kiran Patel",
    phone: "9111222333",
    symptomsSummary: "Cold",
  });
  assert.equal(second.success, true);

  const conflictMove = await clinic.rescheduleAppointment({
    bookingId,
    newSlotId: slotA.slotId,
  });
  assert.equal(conflictMove.success, false);
  assert.equal(conflictMove.slotTaken, true);
  assert.ok(Array.isArray(conflictMove.alternatives));

  // Cancel Meera's booking and verify slot B is released back to AVAILABLE
  const cancelled = await clinic.cancelAppointment({
    bookingId,
    reason: "Feeling better",
  });
  assert.equal(cancelled.success, true);
  assert.equal(cancelled.booking.status, "CANCELLED");
  assert.equal(cancelled.releasedSlotId, slotB.slotId);

  const afterCancel = await clinic.listSlots({
    doctorId: "DOC-AMBUJ",
    date: "2026-12-21",
  });
  assert.equal(
    afterCancel.find((s) => s.slotId === slotB.slotId).status,
    "AVAILABLE"
  );

  // Double-cancel rejected cleanly
  const cancelledAgain = await clinic.cancelAppointment({ bookingId });
  assert.equal(cancelledAgain.success, false);
  assert.equal(cancelledAgain.alreadyCancelled, true);
});

test("plain clinic tools expose findBookings, rescheduleBooking, and cancelBooking", async () => {
  const dao = createMemoryDao();
  const clinic = createClinicService(dao);
  const ctx = {
    callId: "CALL-CR-1",
    patientName: "Ananya Rao",
    phone: "9988776655",
    language: "en-IN",
  };
  const tools = createPlainClinicTools(clinic, ctx);

  const slots = await tools.findSlots({ doctorName: "Dr. Priya Sharma", date: "2026-12-21" });
  const booked = await tools.bookSlot({
    slotId: slots.availableSlots[0].slotId,
    patientName: "Ananya Rao",
    phone: "9988776655",
    symptomsSummary: "Routine checkup",
  });
  assert.equal(booked.success, true);

  const found = await tools.findBookings({});
  assert.equal(found.count, 1);

  const moved = await tools.rescheduleBooking({
    newSlotId: slots.availableSlots[1].slotId,
  });
  assert.equal(moved.success, true);

  const cancelled = await tools.cancelBooking({ reason: "Travel" });
  assert.equal(cancelled.success, true);
  assert.equal(ctx.bookingId, null);
});

test("HTTP routes: /api/bookings/lookup, /reschedule, and /cancel", async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const slotsRes = await fetch(`${base}/api/slots?doctorId=DOC-ROHIT`);
    const { slots } = await slotsRes.json();
    const open = slots.filter((s) => s.status === "AVAILABLE");
    assert.ok(open.length >= 2);

    const bookRes = await fetch(`${base}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slotId: open[0].slotId,
        doctorId: open[0].doctorId,
        slotTime: open[0].slotTime,
        patientName: "Vikram Joshi",
        phone: "9870011223",
        symptoms: "Joint stiffness",
      }),
    });
    const booked = await bookRes.json();
    assert.equal(bookRes.status, 201);
    const id = booked.booking.bookingId;

    const lookupRes = await fetch(`${base}/api/bookings/lookup?phone=9870011223`);
    const lookup = await lookupRes.json();
    assert.equal(lookupRes.status, 200);
    assert.ok(lookup.bookings.some((b) => b.bookingId === id));

    const reschedRes = await fetch(`${base}/api/bookings/${id}/reschedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newSlotId: open[1].slotId, reason: "Late meeting" }),
    });
    const resched = await reschedRes.json();
    assert.equal(reschedRes.status, 200);
    assert.equal(resched.booking.slotId, open[1].slotId);

    const cancelRes = await fetch(`${base}/api/bookings/${id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Reschedule not needed" }),
    });
    const cancelled = await cancelRes.json();
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelled.booking.status, "CANCELLED");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
