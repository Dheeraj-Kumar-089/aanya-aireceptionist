import { createHash, randomUUID } from "node:crypto";
import { EMERGENCY_CONTACTS } from "./safetyTriage.js";

function todayIST() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}`;
}

export function createClinicService(repo) {
  async function checkAvailability({ date, specialty, doctorId } = {}) {
    const targetDate = !date || date === "today" ? todayIST() : date;
    const doctors = await repo.listDoctors();
    const matchingDoctors = doctors.filter((d) => {
      if (doctorId && d.doctorId !== doctorId) return false;
      if (specialty) {
        const needle = specialty.toLowerCase();
        const matchesSpecialty = d.specialty.toLowerCase().includes(needle);
        const matchesCondition = (d.conditions || []).some((c) =>
          needle.includes(c.toLowerCase()) || c.toLowerCase().includes(needle)
        );
        return matchesSpecialty || matchesCondition;
      }
      return true;
    });

    const selectedDoctors = matchingDoctors.length ? matchingDoctors : doctors;
    const slotLists = await Promise.all(
      selectedDoctors.map((d) =>
        repo.listSlots({ doctorId: d.doctorId, date: targetDate })
      )
    );

    const availableSlots = slotLists
      .flat()
      .filter((s) => s.status === "AVAILABLE")
      .sort((a, b) => a.slotTime.localeCompare(b.slotTime));

    return {
      success: true,
      date: targetDate,
      doctors: selectedDoctors,
      availableSlots,
    };
  }

  async function bookAppointment({
    patientName,
    age,
    phone,
    doctorId,
    slotTime,
    symptoms,
    notes,
  }) {
    if (!patientName || !doctorId || !slotTime) {
      return {
        success: false,
        error: "patientName, doctorId, and slotTime are required.",
      };
    }

    const doctor = await repo.getDoctor(doctorId);
    if (!doctor) {
      return { success: false, error: `Doctor ${doctorId} not found.` };
    }

    const digest = createHash("sha256")
      .update(`${phone || patientName}|${doctorId}|${slotTime}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();

    const booking = {
      bookingId: `AANYA-${digest}`,
      patientName: String(patientName).trim(),
      age: age ? Number(age) : null,
      phone: String(phone || "Not provided").trim(),
      doctorId: doctor.doctorId,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      slotTime,
      date: slotTime.slice(0, 10),
      displayTime: new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(slotTime)),
      symptoms: String(symptoms || "").trim(),
      notes: String(notes || "").trim(),
      status: "CONFIRMED",
      createdAt: new Date().toISOString(),
    };

    const result = await repo.bookSlotAndSaveBooking({
      doctorId,
      slotTime,
      booking,
    });

    if (!result.ok) {
      return { success: false, error: result.reason };
    }

    return {
      success: true,
      booking: result.booking,
    };
  }

  async function escalateEmergency({
    callId,
    callerName,
    callerAge,
    phone,
    symptoms,
    reason,
  }) {
    const id = callId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const existing = await repo.getCallLog(id);
    const now = new Date().toISOString();

    const entry = {
      ...(existing || {
        callId: id,
        createdAt: now,
        transcript: [],
      }),
      callerName: callerName || existing?.callerName || "Unknown caller",
      callerAge: callerAge || existing?.callerAge || null,
      phone: phone || existing?.phone || "Not provided",
      symptoms: symptoms || existing?.symptoms || reason || "Emergency symptoms",
      isEmergency: true,
      escalationStatus: "ESCALATED",
      escalationReason: reason || "Red-flag medical symptoms detected",
      emergencyNumbersGiven: [
        EMERGENCY_CONTACTS.emergencyHelpline,
        EMERGENCY_CONTACTS.ambulanceDispatch,
        EMERGENCY_CONTACTS.nationalEmergency,
      ],
      updatedAt: now,
    };

    await repo.saveCallLog(entry);
    return {
      success: true,
      escalated: true,
      callId: id,
      emergencyContacts: EMERGENCY_CONTACTS,
      log: entry,
    };
  }

  async function logCall({
    callId,
    callerName,
    callerAge,
    phone,
    symptoms,
    summary,
    bookingId,
    transcript,
    isEmergency,
  }) {
    const id = callId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const existing = await repo.getCallLog(id);
    const now = new Date().toISOString();

    const entry = {
      ...(existing || { callId: id, createdAt: now, transcript: [] }),
      callerName: callerName || existing?.callerName || "Unknown caller",
      callerAge: callerAge ?? existing?.callerAge ?? null,
      phone: phone || existing?.phone || "Not provided",
      symptoms: symptoms || existing?.symptoms || "",
      summary: summary || existing?.summary || "",
      bookingId: bookingId || existing?.bookingId || null,
      isEmergency: Boolean(isEmergency ?? existing?.isEmergency),
      transcript: transcript || existing?.transcript || [],
      updatedAt: now,
    };

    await repo.saveCallLog(entry);
    return { success: true, callId: id, log: entry };
  }

  async function getDashboardData() {
    const [doctors, bookings, callLogs, advisories] = await Promise.all([
      repo.listDoctors(),
      repo.listBookings(),
      repo.listCallLogs(),
      repo.listAdvisories(),
    ]);

    const escalations = callLogs.filter((c) => c.isEmergency);

    return {
      storageMode: repo.mode,
      doctors,
      bookings,
      escalations,
      callLogs,
      advisories,
    };
  }

  return {
    checkAvailability,
    bookAppointment,
    escalateEmergency,
    logCall,
    getDashboardData,
    listDoctors: () => repo.listDoctors(),
    listSlots: (opts) => repo.listSlots(opts),
    listBookings: () => repo.listBookings(),
    listCallLogs: () => repo.listCallLogs(),
    listAdvisories: () => repo.listAdvisories(),
  };
}
