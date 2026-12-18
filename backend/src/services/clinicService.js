import { createHash, randomUUID } from "node:crypto";
import { EMERGENCY_CONTACTS } from "./safetyTriage.js";
import { eventBus } from "./eventBus.js";

function todayIST(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}`;
}

function addDaysToIsoDate(isoDate, daysToAdd) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + daysToAdd);
  return dt.toISOString().slice(0, 10);
}

export function resolveDateIST(dateInput, now = new Date()) {
  const today = todayIST(now);
  if (!dateInput) return { date: today, valid: true };

  const cleaned = String(dateInput).trim().toLowerCase();
  if (cleaned === "today" || cleaned === "aaj" || cleaned === "आज") {
    return { date: today, valid: true };
  }
  if (cleaned === "tomorrow" || cleaned === "kal" || cleaned === "कल") {
    return { date: addDaysToIsoDate(today, 1), valid: true };
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const [y, m, d] = cleaned.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const isRealDate =
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d;
    if (isRealDate) return { date: cleaned, valid: true };
  }

  return { date: cleaned, valid: false };
}

export function isSunday(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

const SYMPTOM_KEYWORDS_BY_SPECIALTY = {
  "General Medicine": [
    "fever",
    "bukhar",
    "बुखार",
    "cold",
    "zukam",
    "jukam",
    "जुकाम",
    "flu",
    "viral",
    "infection",
    "bp",
    "blood pressure",
    "hypertension",
    "diabetes",
    "weakness",
    "kamzori",
    "cough",
    "khansi",
    "खांसी",
    "throat",
    "headache",
    "routine",
    "general",
    "ambuj",
  ],
  Pulmonology: [
    "asthma",
    "dama",
    "दमा",
    "copd",
    "chronic cough",
    "purani khansi",
    "wheezing",
    "wheeze",
    "respiratory",
    "lung",
    "lungs",
    "congestion",
    "chest congestion",
    "pulmonology",
    "pulmonologist",
    "neeraj",
  ],
};

function getDoctorKeywords(doc) {
  const base = Array.isArray(doc.conditions) ? doc.conditions : [];
  const extra = SYMPTOM_KEYWORDS_BY_SPECIALTY[doc.specialty] || [];
  return [...new Set([...base, ...extra].map((k) => String(k).toLowerCase()))];
}

export function matchDoctors(doctors, { doctorId, doctorName, specialty, department, symptom } = {}) {
  const idQ = String(doctorId || "").trim().toLowerCase();
  if (idQ) {
    const byId = doctors.filter((d) => d.doctorId.toLowerCase() === idQ);
    if (byId.length > 0) return byId;
  }

  const nameQ = String(doctorName || "").trim().toLowerCase();
  if (nameQ) {
    const byName = doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(nameQ) ||
        d.doctorId.toLowerCase().includes(nameQ)
    );
    if (byName.length > 0) return byName;
  }

  const deptQ = String(department || specialty || "").trim().toLowerCase();
  if (deptQ) {
    const byDept = doctors.filter((d) => {
      const matchesSpecialty = d.specialty.toLowerCase().includes(deptQ);
      const matchesCondition = getDoctorKeywords(d).some(
        (kw) => deptQ.includes(kw) || kw.includes(deptQ)
      );
      return matchesSpecialty || matchesCondition;
    });
    if (byDept.length > 0) return byDept;
  }

  const symptomQ = String(symptom || "").trim().toLowerCase();
  if (symptomQ) {
    const scored = doctors
      .map((doc) => ({
        doc,
        score: getDoctorKeywords(doc).filter((kw) => symptomQ.includes(kw)).length,
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    if (scored.length > 0) {
      const topScore = scored[0].score;
      return scored.filter((item) => item.score === topScore).map((item) => item.doc);
    }
  }

  return doctors;
}

export function buildDoctorPreVisitBrief({ patientName, age, symptoms, doctorName, specialty, displayTime }) {
  const who = age ? `${patientName} (${age}y)` : patientName;
  const issue = (symptoms || "Winter OPD consultation").trim();
  return `${who} · ${issue} · ${doctorName} (${specialty}) @ ${displayTime}`;
}

export function createClinicService(repo) {
  const activeCalls = new Map();

  function upsertActiveCall({
    callId,
    callerName,
    language = "en-IN",
    status = "ACTIVE",
    lastUtterance = "",
    stage = "intake",
  }) {
    const now = new Date().toISOString();
    const prev = activeCalls.get(callId) || {
      callId,
      startedAt: now,
      turnCount: 0,
    };
    const next = {
      ...prev,
      callerName: callerName || prev.callerName || "Incoming Caller",
      language,
      status,
      stage,
      lastUtterance: lastUtterance || prev.lastUtterance || "",
      turnCount: lastUtterance ? prev.turnCount + 1 : prev.turnCount,
      updatedAt: now,
    };
    if (status === "COMPLETED" || status === "ESCALATED") {
      activeCalls.delete(callId);
    } else {
      activeCalls.set(callId, next);
    }
    eventBus.emitEvent("call:updated", next);
    return next;
  }

  async function markCallDisconnected({ callId, reason = "Caller disconnected mid-call" }) {
    if (!callId) return { ok: false };
    const active = activeCalls.get(callId);
    const existing = await repo.getCallLog(callId);
    activeCalls.delete(callId);

    const alreadyResolved =
      existing?.bookingId ||
      existing?.isEmergency ||
      active?.status === "COMPLETED" ||
      active?.status === "ESCALATED";

    if (alreadyResolved || (!active && !existing)) {
      return { ok: true, callbackNeeded: false };
    }

    const now = new Date().toISOString();
    const entry = {
      ...(existing || {
        callId,
        createdAt: active?.startedAt || now,
        transcript: [],
      }),
      callerName: existing?.callerName || active?.callerName || "Unknown caller",
      callerAge: existing?.callerAge ?? null,
      phone: existing?.phone || "Not provided",
      symptoms: existing?.symptoms || active?.lastUtterance || "Mid-call disconnect",
      summary:
        existing?.summary ||
        `Abnormal mid-call disconnect (${active?.stage || "intake"}): ${reason}`,
      isEmergency: Boolean(existing?.isEmergency),
      callbackNeeded: true,
      disconnectStatus: "ABNORMAL_DISCONNECT",
      disconnectReason: reason,
      language: active?.language || existing?.language || "en-IN",
      updatedAt: now,
    };

    await repo.saveCallLog(entry);
    eventBus.emitEvent("call:disconnected", entry);
    return { ok: true, callbackNeeded: true, log: entry };
  }

  async function acknowledgeCallback(callId) {
    const existing = await repo.getCallLog(callId);
    if (!existing) return { success: false, error: "Call log not found." };
    const updated = {
      ...existing,
      callbackNeeded: false,
      disconnectStatus: "CALLBACK_COMPLETED",
      updatedAt: new Date().toISOString(),
    };
    await repo.saveCallLog(updated);
    eventBus.emitEvent("call:callback_resolved", updated);
    return { success: true, log: updated };
  }

  async function checkAvailability({
    date,
    specialty,
    department,
    doctorId,
    doctorName,
    symptom,
    now,
  } = {}) {
    const resolved = resolveDateIST(date, now);
    if (!resolved.valid) {
      return {
        success: false,
        error: `Invalid date '${date}'. Use YYYY-MM-DD, 'today', or 'tomorrow'.`,
        availableSlots: [],
      };
    }

    const targetDate = resolved.date;

    if (isSunday(targetDate)) {
      return {
        success: true,
        date: targetDate,
        clinicClosed: true,
        nextOpenDate: addDaysToIsoDate(targetDate, 1),
        message:
          "OPD is closed on Sundays. Clinic hours are Monday to Saturday, 10:30 AM to 6:00 PM IST.",
        doctors: [],
        availableSlots: [],
      };
    }

    const doctors = await repo.listDoctors();
    const selectedDoctors = matchDoctors(doctors, {
      doctorId,
      doctorName,
      specialty,
      department,
      symptom,
    });

    const slotLists = await Promise.all(
      selectedDoctors.map((d) =>
        repo.listSlots({ doctorId: d.doctorId, date: targetDate })
      )
    );

    // Cap at 2 open slots per matched doctor so voice responses stay crisp.
    const availableSlots = slotLists
      .flatMap((list) =>
        list
          .filter((s) => s.status === "AVAILABLE")
          .sort((a, b) => a.slotTime.localeCompare(b.slotTime))
          .slice(0, 2)
      )
      .sort((a, b) => a.slotTime.localeCompare(b.slotTime));

    return {
      success: true,
      date: targetDate,
      clinicClosed: false,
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

    const displayTime = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(slotTime));

    const cleanName = String(patientName).trim();
    const parsedAge = age ? Number(age) : null;
    const cleanSymptoms = String(symptoms || "").trim();
    const doctorBrief = buildDoctorPreVisitBrief({
      patientName: cleanName,
      age: parsedAge,
      symptoms: cleanSymptoms,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      displayTime,
    });

    const booking = {
      bookingId: `AANYA-${digest}`,
      patientName: cleanName,
      age: parsedAge,
      phone: String(phone || "Not provided").trim(),
      doctorId: doctor.doctorId,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      slotTime,
      date: slotTime.slice(0, 10),
      displayTime,
      symptoms: cleanSymptoms,
      doctorBrief,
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

    eventBus.emitEvent("booking:created", result.booking);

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
    language,
  }) {
    const id = callId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const existing = await repo.getCallLog(id);
    const now = new Date().toISOString();

    activeCalls.delete(id);

    const entry = {
      ...(existing || {
        callId: id,
        createdAt: now,
        transcript: [],
      }),
      callerName: callerName || existing?.callerName || "Unknown caller",
      callerAge: callerAge ?? existing?.callerAge ?? null,
      phone: phone || existing?.phone || "Not provided",
      symptoms: symptoms || existing?.symptoms || reason || "Emergency symptoms",
      isEmergency: true,
      callbackNeeded: false,
      escalationStatus: "ESCALATED",
      escalationReason: reason || "Red-flag medical symptoms detected",
      language: language || existing?.language || "en-IN",
      emergencyNumbersGiven: [
        EMERGENCY_CONTACTS.nationalEmergency,
        EMERGENCY_CONTACTS.nationalAmbulance,
        EMERGENCY_CONTACTS.emergencyHelpline,
        EMERGENCY_CONTACTS.ambulanceDispatch,
      ],
      updatedAt: now,
    };

    await repo.saveCallLog(entry);
    eventBus.emitEvent("escalation:created", entry);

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
    doctorBrief,
    bookingId,
    transcript,
    isEmergency,
    language,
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
      doctorBrief: doctorBrief || existing?.doctorBrief || "",
      bookingId: bookingId || existing?.bookingId || null,
      isEmergency: Boolean(isEmergency ?? existing?.isEmergency),
      callbackNeeded: false,
      language: language || existing?.language || "en-IN",
      transcript: transcript || existing?.transcript || [],
      updatedAt: now,
    };

    if (bookingId || isEmergency) {
      activeCalls.delete(id);
    }

    await repo.saveCallLog(entry);
    eventBus.emitEvent("call:logged", entry);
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
    const callbackAlerts = callLogs.filter((c) => c.callbackNeeded);

    return {
      storageMode: repo.mode,
      doctors,
      bookings,
      escalations,
      callbackAlerts,
      activeCalls: Array.from(activeCalls.values()),
      callLogs,
      advisories,
    };
  }

  return {
    checkAvailability,
    bookAppointment,
    escalateEmergency,
    logCall,
    upsertActiveCall,
    markCallDisconnected,
    acknowledgeCallback,
    getDashboardData,
    listDoctors: () => repo.listDoctors(),
    listSlots: (opts) => repo.listSlots(opts),
    listBookings: () => repo.listBookings(),
    listCallLogs: () => repo.listCallLogs(),
    listAdvisories: () => repo.listAdvisories(),
  };
}
