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
    "body ache",
    "sore throat",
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
    "breathlessness history",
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
  const dept = doc.department || doc.specialty;
  const base = Array.isArray(doc.conditions) ? doc.conditions : [];
  const extra = SYMPTOM_KEYWORDS_BY_SPECIALTY[dept] || [];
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
      const dept = (d.department || d.specialty || "").toLowerCase();
      const matchesSpecialty = dept.includes(deptQ);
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
      .map((doc) => {
        const directMatches = (doc.conditions || []).filter((kw) =>
          symptomQ.includes(String(kw).toLowerCase())
        ).length;
        const specialtyMatches = getDoctorKeywords(doc).filter((kw) =>
          symptomQ.includes(kw)
        ).length;
        return {
          doc,
          score: directMatches * 2 + specialtyMatches,
        };
      })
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

export function parseSlotId(slotId) {
  if (!slotId || !String(slotId).includes("#")) return null;
  const [doctorId, startTime] = String(slotId).split("#");
  if (!doctorId || !startTime) return null;
  return { doctorId, startTime };
}

const STALE_ACTIVE_CALL_MS = 3 * 60 * 1000;

export function createClinicService(repo) {
  const activeCalls = new Map();

  function pruneStaleActiveCalls(maxAgeMs = STALE_ACTIVE_CALL_MS) {
    const cutoff = Date.now() - Math.max(0, maxAgeMs);
    const prunedIds = [];
    for (const [id, call] of activeCalls.entries()) {
      const ts = Date.parse(call.updatedAt || call.startedAt || "") || 0;
      if (maxAgeMs === 0 || ts <= cutoff) {
        activeCalls.delete(id);
        prunedIds.push(id);
        eventBus.emitEvent("call:updated", { ...call, status: "ENDED" });
      }
    }
    return prunedIds;
  }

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
      existing?.outcome === "BOOKED" ||
      existing?.outcome === "EMERGENCY" ||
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
        startedAt: active?.startedAt || now,
        transcript: [],
      }),
      callerName: existing?.callerName || active?.callerName || "Unknown caller",
      callerAge: existing?.callerAge ?? null,
      phone: existing?.phone || "Not provided",
      symptoms: existing?.symptoms || active?.lastUtterance || "Mid-call disconnect",
      summary:
        existing?.summary ||
        `Abnormal mid-call disconnect (${active?.stage || "intake"}): ${reason}`,
      outcome: "DROPPED",
      endedAt: now,
      isEmergency: Boolean(existing?.isEmergency),
      callbackNeeded: true,
      disconnectStatus: "ABNORMAL_DISCONNECT",
      disconnectReason: reason,
      language: active?.language || existing?.language || "en-IN",
      updatedAt: now,
      demo: true,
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

  async function acknowledgeAlert(callId) {
    const existing = await repo.getCallLog(callId);
    if (!existing) return { success: false, error: "Alert not found." };
    const updated = {
      ...existing,
      acknowledged: true,
      acknowledgedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await repo.saveCallLog(updated);
    eventBus.emitEvent("alert:acknowledged", updated);
    return { success: true, alert: updated };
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

    const availableSlots = slotLists
      .flatMap((list) =>
        list
          .filter((s) => s.status === "AVAILABLE")
          .sort((a, b) => (a.startTime || a.slotTime).localeCompare(b.startTime || b.slotTime))
          .slice(0, 2)
      )
      .sort((a, b) => (a.startTime || a.slotTime).localeCompare(b.startTime || b.slotTime));

    return {
      success: true,
      date: targetDate,
      clinicClosed: false,
      doctors: selectedDoctors,
      availableSlots,
    };
  }

  async function bookAppointment({
    slotId,
    patientName,
    age,
    phone,
    doctorId,
    slotTime,
    symptoms,
    symptomsSummary,
    language = "en-IN",
    notes,
  }) {
    const parsed = parseSlotId(slotId);
    const resolvedDoctorId = doctorId || parsed?.doctorId;
    const resolvedStartTime = slotTime || parsed?.startTime;
    const resolvedSlotId =
      slotId ||
      (resolvedDoctorId && resolvedStartTime
        ? `${resolvedDoctorId}#${resolvedStartTime}`
        : null);

    if (!patientName || !resolvedDoctorId || !resolvedStartTime || !resolvedSlotId) {
      return {
        success: false,
        error: "patientName and either slotId or (doctorId + slotTime) are required.",
      };
    }

    const doctor = await repo.getDoctor(resolvedDoctorId);
    if (!doctor) {
      return { success: false, error: `Doctor ${resolvedDoctorId} not found.` };
    }

    const digest = createHash("sha256")
      .update(`${phone || patientName}|${resolvedSlotId}|${Date.now()}`)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();

    const parsedTime = new Date(resolvedStartTime);
    if (Number.isNaN(parsedTime.getTime())) {
      return {
        success: false,
        error: "Invalid slotTime format. Copy the exact slotId from findSlots.",
      };
    }

    const displayTime = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
    }).format(parsedTime);

    const cleanName = String(patientName).trim();
    const parsedAge = age ? Number(age) : null;
    const cleanSymptoms = String(symptomsSummary || symptoms || "").trim();
    const department = doctor.department || doctor.specialty;
    const doctorBrief = buildDoctorPreVisitBrief({
      patientName: cleanName,
      age: parsedAge,
      symptoms: cleanSymptoms,
      doctorName: doctor.name,
      specialty: department,
      displayTime,
    });

    const booking = {
      bookingId: `AANYA-${digest}`,
      slotId: resolvedSlotId,
      patientName: cleanName,
      age: parsedAge,
      phone: String(phone || "Not provided").trim(),
      doctorId: doctor.doctorId,
      doctorName: doctor.name,
      department,
      specialty: department,
      startTime: resolvedStartTime,
      slotTime: resolvedStartTime,
      date: resolvedStartTime.slice(0, 10),
      displayTime,
      language,
      symptomsSummary: cleanSymptoms,
      symptoms: cleanSymptoms,
      doctorBrief,
      notes: String(notes || "Demo data").trim(),
      status: "CONFIRMED",
      demo: true,
      createdAt: new Date().toISOString(),
    };

    const result = await repo.bookSlotAndSaveBooking({
      slotId: resolvedSlotId,
      doctorId: resolvedDoctorId,
      slotTime: resolvedStartTime,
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

  async function bookDemoAppointment({
    slotId,
    doctorId,
    department,
    patientName = "Ramesh Kumar (Demo)",
    age = 68,
    phone = "9811000000",
    symptomsSummary = "Winter fever and cough (Demo)",
    language = "en-IN",
  } = {}) {
    let targetSlotId = slotId;
    if (!targetSlotId) {
      const slots = await repo.listSlots({
        doctorId: doctorId || (department ? undefined : "DOC-AMBUJ"),
        department,
      });
      const firstOpen = slots
        .filter((s) => s.status === "AVAILABLE")
        .sort((a, b) => (a.startTime || a.slotTime).localeCompare(b.startTime || b.slotTime))[0];

      if (!firstOpen) {
        return { success: false, error: "slot taken" };
      }
      targetSlotId = firstOpen.slotId;
    }

    return bookAppointment({
      slotId: targetSlotId,
      patientName,
      age,
      phone,
      symptomsSummary,
      language,
      notes: "Phase 1 demo booking",
    });
  }

  async function escalateEmergency({
    callId,
    callerName,
    callerAge,
    phone,
    symptoms,
    reason,
    matchedTerm,
    category = "medical_emergency",
    language = "en-IN",
    timings,
  }) {
    const id = callId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const existing = await repo.getCallLog(id);
    const now = new Date().toISOString();

    activeCalls.delete(id);

    const entry = {
      ...(existing || {
        callId: id,
        createdAt: now,
        startedAt: now,
        transcript: [],
      }),
      callerName: callerName || existing?.callerName || "Unknown caller",
      callerAge: callerAge ?? existing?.callerAge ?? null,
      phone: phone || existing?.phone || "Not provided",
      symptoms: symptoms || existing?.symptoms || reason || "Emergency symptoms",
      transcriptSnippet: String(symptoms || existing?.symptoms || reason || "").slice(0, 140),
      outcome: "EMERGENCY",
      endedAt: now,
      isEmergency: true,
      redFlag: {
        triggered: true,
        category,
        matchedTerm: matchedTerm || reason || "red_flag",
      },
      acknowledged: false,
      callbackNeeded: false,
      escalationStatus: "ESCALATED",
      escalationReason: reason || "Red-flag medical symptoms detected",
      language: language || existing?.language || "en-IN",
      timings: timings || existing?.timings || { sttMs: 0, agentMs: 0, pollyMs: 0 },
      emergencyNumbersGiven: [
        EMERGENCY_CONTACTS.nationalEmergency,
        EMERGENCY_CONTACTS.nationalAmbulance,
        EMERGENCY_CONTACTS.emergencyHelpline,
        EMERGENCY_CONTACTS.ambulanceDispatch,
      ],
      updatedAt: now,
      demo: true,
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
    outcome,
    redFlag,
    timings,
    language = "en-IN",
  }) {
    const id = callId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const existing = await repo.getCallLog(id);
    const now = new Date().toISOString();
    const resolvedIsEmergency = Boolean(isEmergency ?? existing?.isEmergency);
    const resolvedOutcome =
      outcome ||
      (resolvedIsEmergency
        ? "EMERGENCY"
        : bookingId || existing?.bookingId
        ? "BOOKED"
        : existing?.outcome || "INFO");

    const entry = {
      ...(existing || { callId: id, createdAt: now, startedAt: now, transcript: [] }),
      callerName: callerName || existing?.callerName || "Unknown caller",
      callerAge: callerAge ?? existing?.callerAge ?? null,
      phone: phone || existing?.phone || "Not provided",
      symptoms: symptoms || existing?.symptoms || "",
      transcriptSnippet: String(symptoms || existing?.symptoms || summary || "").slice(0, 140),
      summary: summary || existing?.summary || "",
      doctorBrief: doctorBrief || existing?.doctorBrief || "",
      bookingId: bookingId || existing?.bookingId || null,
      outcome: resolvedOutcome,
      endedAt: resolvedOutcome === "IN_PROGRESS" ? null : now,
      isEmergency: resolvedIsEmergency,
      redFlag: redFlag || existing?.redFlag || { triggered: resolvedIsEmergency, category: null },
      timings: timings || existing?.timings || { sttMs: 0, agentMs: 0, pollyMs: 0 },
      acknowledged: existing?.acknowledged ?? false,
      callbackNeeded: false,
      language: language || existing?.language || "en-IN",
      transcript: transcript || existing?.transcript || [],
      updatedAt: now,
      demo: true,
    };

    if (bookingId || resolvedIsEmergency) {
      activeCalls.delete(id);
    }

    await repo.saveCallLog(entry);
    eventBus.emitEvent("call:logged", entry);
    return { success: true, callId: id, log: entry };
  }

  async function endCall(callId) {
    if (!callId) return { success: false, error: "callId is required." };
    const active = activeCalls.get(callId);
    activeCalls.delete(callId);
    eventBus.emitEvent("call:updated", {
      ...(active || { callId }),
      callId,
      status: "ENDED",
    });

    const existing = await repo.getCallLog(callId);
    if (!existing) {
      return { success: true, callId, updated: false };
    }
    if (existing.outcome !== "IN_PROGRESS") {
      return { success: true, callId, updated: false, log: existing };
    }

    const now = new Date().toISOString();
    const updated = {
      ...existing,
      outcome: "INFO",
      endedAt: existing.endedAt || now,
      summary: existing.summary || existing.symptoms || "Session closed",
      callbackNeeded: false,
      updatedAt: now,
    };
    await repo.saveCallLog(updated);
    eventBus.emitEvent("call:logged", updated);
    return { success: true, callId, updated: true, log: updated };
  }

  async function cleanupStaleCalls({ maxAgeMinutes = 0 } = {}) {
    const maxAgeMs = Math.max(0, Number(maxAgeMinutes) || 0) * 60 * 1000;
    const prunedActiveIds = pruneStaleActiveCalls(maxAgeMs);

    const inProgressLogs = await repo.listCallLogs({ outcome: "IN_PROGRESS" });
    const cutoff = Date.now() - maxAgeMs;
    const clearedCallIds = [];
    const now = new Date().toISOString();

    for (const log of inProgressLogs) {
      const ts = Date.parse(log.updatedAt || log.startedAt || log.createdAt || "") || 0;
      if (maxAgeMs === 0 || ts <= cutoff) {
        const updated = {
          ...log,
          outcome: "INFO",
          endedAt: log.endedAt || now,
          summary: log.summary || log.symptoms || "Stale session cleared",
          callbackNeeded: false,
          updatedAt: now,
        };
        await repo.saveCallLog(updated);
        eventBus.emitEvent("call:logged", updated);
        eventBus.emitEvent("call:updated", { callId: log.callId, status: "ENDED" });
        clearedCallIds.push(log.callId);
      }
    }

    return {
      success: true,
      clearedActiveCalls: prunedActiveIds.length,
      clearedLogs: clearedCallIds.length,
      clearedCallIds,
    };
  }

  async function getDashboardData() {
    pruneStaleActiveCalls();
    const [doctors, bookings, callLogs, advisories] = await Promise.all([
      repo.listDoctors(),
      repo.listBookings(),
      repo.listCallLogs(),
      repo.listAdvisories(),
    ]);

    const escalations = callLogs.filter(
      (c) => c.isEmergency || c.outcome === "EMERGENCY"
    );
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
    bookDemoAppointment,
    escalateEmergency,
    logCall,
    upsertActiveCall,
    endCall,
    cleanupStaleCalls,
    markCallDisconnected,
    acknowledgeCallback,
    acknowledgeAlert,
    getDashboardData,
    listDoctors: () => repo.listDoctors(),
    listSlots: (opts) => repo.listSlots(opts),
    listBookings: (opts) => repo.listBookings(opts),
    listCallLogs: (opts) => repo.listCallLogs(opts),
    listAdvisories: () => repo.listAdvisories(),
  };
}
