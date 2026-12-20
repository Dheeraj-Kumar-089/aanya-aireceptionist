import { randomUUID } from "node:crypto";
import { config } from "../config/config.js";
import { createBedrockClient } from "../config/db.js";
import { buildAanyaSystemPrompt } from "./aanyaPrompt.js";
import {
  EMERGENCY_CONTACTS,
  detectLanguage,
  detectRedFlags,
  safetyGuard,
} from "./safetyTriage.js";
import { routeDepartment } from "./routing.js";
import { createPlainClinicTools } from "../tools/clinicTools.js";
import { runAgent, sanitizeSpokenText } from "../agent/runAgent.js";
import { eventBus } from "./eventBus.js";
import {
  notifySnsEmergency,
  scheduleBookingReminder,
  translateSymptomToEnglish,
} from "./tier2Hooks.js";

function createSessionStore() {
  const sessions = new Map();
  return {
    get(sessionId) {
      if (!sessions.has(sessionId)) {
        sessions.set(sessionId, {
          callId: sessionId,
          startedAt: new Date().toISOString(),
          callStartedLogged: false,
          messages: [],
          offeredSlots: [],
          patientName: null,
          age: null,
          phone: null,
          symptoms: null,
          bookingId: null,
          language: "en-IN",
        });
      }
      return sessions.get(sessionId);
    },
    has(sessionId) {
      return sessions.has(sessionId);
    },
  };
}

const KNOWN_DOCTOR_NAME_PATTERNS = [
  /\b(?:dr\.?\s*)?ambuj(?:\s+garg)?\b/i,
  /\b(?:dr\.?\s*)?neeraj(?:\s+jain)?\b/i,
  /\b(?:dr\.?\s*)?priya(?:\s+sharma)?\b/i,
  /\b(?:dr\.?\s*)?rohit(?:\s+verma)?\b/i,
  /रोहित\s*(?:वर्मा)?/,
  /प्रिया\s*(?:शर्मा)?/,
  /अंबुज\s*(?:गर्ग)?/,
  /नीरज\s*(?:जैन)?/,
];

export function isDoctorName(candidate = "") {
  const cleaned = String(candidate || "").trim();
  if (!cleaned) return false;
  return KNOWN_DOCTOR_NAME_PATTERNS.some((re) => re.test(cleaned));
}

function cleanCapturedName(raw = "") {
  return String(raw || "")
    .replace(/\b(?:and|my|phone|number|no|is|are|so|please|aur|mera|meri|hai|hoon|hu|नहीं|सो|और|मेरा|मेरी|है|फ़ोन|फोन|नंबर)\b.*$/i, "")
    .replace(/^[,.\s]+|[,.\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPhoneDigits(text = "") {
  const str = String(text || "");
  // Match 10 digits with optional +91 prefix and optional hyphens, spaces, or dots (e.g. 738-4315-318, 738-431-5318)
  const candidates = str.match(/(?:\+?91[\s.-]?)?(?:\d[\s.-]?){9}\d/g) || [];
  for (const raw of candidates) {
    const digits = raw.replace(/\D/g, "");
    const tenDigits = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (tenDigits.length === 10) {
      return tenDigits;
    }
  }
  return null;
}

export function extractCallerDetails(session, text) {
  const raw = String(text || "");

  const enNameMatch = raw.match(
    /\b(?:my name is|name is|i am|i'm|this is)\s+([a-zA-Z]+(?:\s+[a-zA-Z]+){0,2})/i
  );
  const hiRomanMatch = raw.match(
    /\b(?:mera naam|naam)\s+([a-zA-Z]+(?:\s+[a-zA-Z]+){0,2})/i
  );
  const hiDevanagariMatch = raw.match(
    /(?:मेरा नाम|नाम)\s+([^\s,।!?]+(?:\s+[^\s,।!?]+){0,2})/
  );

  let candidateName = "";
  if (enNameMatch) candidateName = cleanCapturedName(enNameMatch[1]);
  else if (hiRomanMatch) candidateName = cleanCapturedName(hiRomanMatch[1]);
  else if (hiDevanagariMatch) candidateName = cleanCapturedName(hiDevanagariMatch[1]);

  if (
    candidateName &&
    candidateName.length >= 2 &&
    !isDoctorName(candidateName) &&
    !/^(caller|patient|doctor|dr|sir|madam|ji|रोल|नंबर|फ़ोन|फोन)$/i.test(candidateName)
  ) {
    session.patientName = candidateName;
  }

  const ageMatch =
    raw.match(/\b(\d{1,3})\s*(?:years?|yrs?|old|saal|साल)\b/i) ||
    raw.match(/\b(?:umar|age|उम्र)\s*(?:is|hai|:)?\s*(\d{1,3})\b/i) ||
    raw.match(/,\s*(\d{2})\b/);
  if (ageMatch) session.age = Number(ageMatch[1]);

  const phone = extractPhoneDigits(raw);
  if (phone) session.phone = phone;
}

export function createAiService(
  clinicService,
  { bedrockClientFactory = createBedrockClient } = {}
) {
  const sessions = createSessionStore();

  async function handleMockTurn(session, message, { onToolStart } = {}) {
    const toolCalls = [];
    const text = message.trim();
    const isHindi = session.language === "hi-IN";
    const plainTools = createPlainClinicTools(clinicService, session);

    extractCallerDetails(session, text);

    const isHumanRequest =
      /\b(human|person|reception|receptionist|staff|transfer|baat karwao|insaan)\b|रिसेप्शन|इंसान|बात कराओ/i.test(
        text
      );
    if (isHumanRequest) {
      return {
        reply: isHindi
          ? `मैं यहाँ से कॉल ट्रांसफर नहीं कर सकती, कृपया हमारे रिसेप्शन डेस्क ${EMERGENCY_CONTACTS.receptionDesk} पर सोमवार से शनिवार, सुबह 10:30 से शाम 6 बजे तक बात करें।`
          : `I cannot transfer calls directly from here, so please reach our front desk staff at ${EMERGENCY_CONTACTS.receptionDesk} Monday to Saturday, 10:30 AM to 6:00 PM IST.`,
        toolCalls,
        escalated: false,
      };
    }

    const isOutOfScope =
      /\b(medicine|tablet|dawai|dosage|dose|diagnose|diagnosis|prescription|insurance|cashless|icu|admission|surgery)\b|दवाई|दवा|इलाज|बीमा/i.test(
        text
      );
    if (isOutOfScope) {
      return {
        reply: isHindi
          ? "मैं चिकित्सकीय सलाह, निदान या दवाई नहीं बता सकती। अगर आप चाहें तो मैं डॉक्टर से अपॉइंटमेंट बुक कर सकती हूँ।"
          : "I cannot advise on diagnoses or medicines, but I would be glad to book a doctor appointment for you.",
        toolCalls,
        escalated: false,
      };
    }

    const hasSymptoms =
      /\b(fever|bukhar|cough|khansi|cold|zukam|jukam|chills|flu|viral|throat|body ache|sore throat|headache|weakness|kamzori|asthma|copd|wheez|congestion)\b|बुखार|खांसी|जुकाम|दमा|कमज़ोरी|बदन दर्द|गले में दर्द/i.test(
        text
      );
    if (hasSymptoms) {
      session.symptoms = session.symptoms ? `${session.symptoms}; ${text}` : text;
    }

    const preferredDate = /\b(tomorrow|kal)\b|कल/i.test(text)
      ? "tomorrow"
      : session.suggestedNextDate || "today";

    const wantsSlotOrBooking =
      /\b(book|appointment|slot|doctor|see a doctor|visit|morning|afternoon|yes|confirm|first|second|pehla|doosra|dusra|haan|ha|theek|ok|okay|kar do|milna|11:30|2:30|10:30|4:00|5:00)\b|अपॉइंटमेंट|डॉक्टर|स्लॉट|हाँ|हां|पहला|दूसरा|बुक|मिलना/i.test(
        text
      );

    if (session.offeredSlots.length > 0 && !session.bookingId) {
      const lower = text.toLowerCase();
      let chosen = null;
      for (const slot of session.offeredSlots) {
        if (lower.includes(slot.displayTime.toLowerCase())) {
          chosen = slot;
          break;
        }
      }
      if (
        !chosen &&
        /\b(yes|confirm|book it|book|first|1st|pehla|haan|ha|theek|that works|okay|ok|kar do)\b|हाँ|हां|पहला|बुक|ठीक/i.test(
          lower
        )
      ) {
        chosen = session.offeredSlots[0];
      } else if (
        !chosen &&
        /\b(second|2nd|doosra|dusra|later|afternoon|shaam)\b|दूसरा|बाद/i.test(lower) &&
        session.offeredSlots[1]
      ) {
        chosen = session.offeredSlots[1];
      }

      if (chosen) {
        await onToolStart?.("bookSlot");
        const callerName = session.patientName || "Ramesh";
        const bookingResult = await plainTools.bookSlot({
          slotId: chosen.slotId,
          patientName: callerName,
          phone: session.phone || "9800000000",
          age: session.age,
          symptomsSummary: session.symptoms || "Winter fever and cough",
          language: session.language,
        });
        toolCalls.push({ tool: "bookSlot", result: bookingResult });

        if (bookingResult.success) {
          return {
            reply: isHindi
              ? `आपका अपॉइंटमेंट ${chosen.doctorName} के साथ ${chosen.date} को ${chosen.displayTime} बजे कन्फर्म हो गया है, और बुकिंग नंबर ${bookingResult.booking.bookingId} है। कृपया गर्म कपड़े पहनकर आएं।`
              : `I have confirmed your appointment with ${chosen.doctorName} on ${chosen.date} at ${chosen.displayTime}, and your booking reference is ${bookingResult.booking.bookingId}. Please stay warm.`,
            toolCalls,
            booking: bookingResult.booking,
            escalated: false,
          };
        }

        if (bookingResult.slotTaken) {
          const refreshed = await plainTools.findSlots({
            department: chosen.department,
            date: chosen.date,
          });
          session.offeredSlots = refreshed.availableSlots.slice(0, 2);
          const alt = session.offeredSlots
            .map((s) => `${s.displayTime} (${s.doctorName})`)
            .join(" or ");
          return {
            reply: alt
              ? `That slot was just taken. We still have ${alt} open—which works better?`
              : "That slot was just taken and today is now full. Would you like me to check tomorrow?",
            toolCalls,
            escalated: false,
          };
        }
      }
    }

    if (hasSymptoms || wantsSlotOrBooking) {
      await onToolStart?.("findSlots");
      const routed = routeDepartment(session.symptoms || text);
      const availability = await plainTools.findSlots({
        department: routed.department,
        symptom: session.symptoms || text,
        date: preferredDate,
      });
      toolCalls.push({ tool: "findSlots", result: availability });

      if (availability.clinicClosed) {
        session.suggestedNextDate = availability.nextOpenDate;
        return {
          reply: isHindi
            ? `रविवार को ओपीडी बंद रहती है। क्या मैं सोमवार ${availability.nextOpenDate} के लिए सुबह का स्लॉट देख लूँ?`
            : `Our OPD is closed on Sundays, and clinic hours are Monday to Saturday, 10:30 AM to 6:00 PM IST. Would you like me to check slots for ${availability.nextOpenDate} instead?`,
          toolCalls,
          escalated: false,
        };
      }
      session.suggestedNextDate = null;

      const topTwo = availability.availableSlots.slice(0, 2);
      session.offeredSlots = topTwo;

      if (topTwo.length === 0) {
        return {
          reply: isHindi
            ? "आज के सभी स्लॉट भर चुके हैं। क्या मैं कल सुबह के लिए समय देख लूँ?"
            : "I checked our schedule for today, and all slots are currently full. Would you like me to check tomorrow morning instead?",
          toolCalls,
          escalated: false,
        };
      }

      const slotSummary = topTwo
        .map((s) => `${s.displayTime} (${s.doctorName})`)
        .join(isHindi ? " या " : " or ");

      if (isHindi) {
        const prefix = hasSymptoms
          ? "इस ठंड में आपकी तबीयत खराब होने का सुनकर मुझे दुख हुआ।"
          : "मैं अपॉइंटमेंट बुक करने में आपकी मदद कर सकती हूँ।";
        const askSlot = session.patientName
          ? `हमारे पास ${slotSummary} का समय उपलब्ध है—आप कौन सा समय कन्फर्म करना चाहेंगे?`
          : `हमारे पास ${slotSummary} का समय खाली है—कृपया अपना नाम और पसंदीदा समय बताएं?`;
        return {
          reply: `${prefix} ${askSlot}`,
          toolCalls,
          escalated: false,
        };
      }

      const prefix = hasSymptoms
        ? "I am sorry you are feeling unwell in this cold weather."
        : "I would be glad to help with an appointment.";
      const askName = session.patientName
        ? `We have openings at ${slotSummary}—which slot would you like me to confirm?`
        : `We have openings at ${slotSummary}—may I know your name and which time suits you?`;

      return {
        reply: `${prefix} ${askName}`,
        toolCalls,
        escalated: false,
      };
    }

    return {
      reply: isHindi
        ? "नमस्ते, मैं अन्या विंटर केयर क्लिनिक से बोल रही हूँ। आज आपकी क्या तबीयत है और मैं आपकी कैसे मदद कर सकती हूँ?"
        : "Hello, this is Aanya at Aanya Winter Care Clinic. How are you feeling today, and how can I help you?",
      toolCalls,
      escalated: false,
    };
  }

  async function processChat({
    sessionId,
    message,
    language,
    sttMs = 0,
    onToolStart,
    onSentence,
    cancelSignal,
  }) {
    const sid = sessionId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const session = sessions.get(sid);
    const cleanMessage = String(message || "").trim();

    extractCallerDetails(session, cleanMessage);

    const prevLanguage = session.language;
    if (language === "hi-IN" || language === "en-IN") {
      session.language = language;
    } else {
      const hasDevanagari = /[\u0900-\u097F]/.test(cleanMessage);
      const hasLatinWords = /[a-zA-Z]{2,}/.test(cleanMessage);
      const guessed = detectLanguage(cleanMessage);
      if (hasDevanagari) {
        session.language = "hi-IN";
      } else if (guessed === "hi-IN" && hasLatinWords) {
        // Only override Hinglish -> English when pure English grammar dominates Hindi cues
        const hindiCueCount = (
          cleanMessage.match(
            /\b(mujhe|mera|meri|mere|bukhar|khansi|zukam|jukam|dard|saans|seene|chhati|behosh|namaste|namaskar|hai|hoon|hu|haan|nahi|nahin|aaj|kal|subah|shaam|dopahar|batao|bataiye|kripya|chahiye|samay|baje|kya|kaise|kaun|bhejo|karna|kar do|kijiye|milna|tabiyat|bimar|theek|umar|saal|naam)\b/gi
          ) || []
        ).length;
        const englishGrammarCount = (
          cleanMessage.match(
            /\b(can|could|you|give|me|list|show|tell|please|would|want|need|what|when|which|have|week|whole|bullet|points|switch|available|open|for|with|and|the|are|is|there|my)\b/gi
          ) || []
        ).length;
        session.language =
          englishGrammarCount >= 2 && englishGrammarCount > hindiCueCount
            ? "en-IN"
            : "hi-IN";
      } else if (hasLatinWords) {
        session.language = "en-IN";
      }
    }
    session.messages.push({ role: "user", text: cleanMessage });

    if (!session.callStartedLogged) {
      session.callStartedLogged = true;
      await clinicService.logCall({
        callId: session.callId,
        callerName: session.patientName || "Incoming Caller",
        callerAge: session.age,
        phone: session.phone || "Not provided",
        symptoms: cleanMessage,
        outcome: "IN_PROGRESS",
        language: session.language,
        redFlag: { triggered: false, category: null },
        transcript: session.messages,
      });
      eventBus.emitEvent("call_started", {
        callId: session.callId,
        language: session.language,
        startedAt: session.startedAt,
      });
    }

    clinicService.upsertActiveCall({
      callId: session.callId,
      callerName: session.patientName || "Caller",
      language: session.language,
      status: "ACTIVE",
      lastUtterance: cleanMessage,
      stage: session.offeredSlots.length ? "slot_selection" : "intake",
    });

    const agentStart = performance.now();
    const guard = safetyGuard(cleanMessage, session.language);
    const triage = detectRedFlags(cleanMessage, session.language);

    // Hard Rule 1: Deterministic safetyGuard BEFORE LLM
    if (guard.triggered) {
      const agentMs = Math.max(1, Math.round(performance.now() - agentStart));
      const escalation = await clinicService.escalateEmergency({
        callId: session.callId,
        callerName: session.patientName || "Caller",
        callerAge: session.age,
        phone: session.phone,
        symptoms: cleanMessage,
        reason: `${guard.category}: ${guard.matchedTerm}`,
        matchedTerm: guard.matchedTerm,
        category: guard.category,
        language: session.language,
        timings: { sttMs, agentMs, pollyMs: 0 },
      });

      const reply = guard.reply;
      session.messages.push({ role: "assistant", text: reply });
      void notifySnsEmergency(escalation.log);
      eventBus.emitEvent("emergency_alert", escalation.log);
      eventBus.emitEvent("call_ended", {
        callId: session.callId,
        outcome: "EMERGENCY",
      });

      return {
        sessionId: sid,
        provider: config.AI_PROVIDER,
        agentMode: config.AGENT_MODE,
        language: session.language,
        reply,
        escalated: true,
        emergencyContacts: EMERGENCY_CONTACTS,
        toolCalls: [{ tool: "escalateToStaff", result: escalation }],
        safetyCheck: {
          status: "emergency",
          triggered: true,
          category: guard.category,
          matchedTerm: guard.matchedTerm,
          matchedTriggers: triage.matchedTriggers,
        },
        telemetry: { sttMs, agentMs, llmMs: agentMs, ttsMs: 0, pollyMs: 0 },
      };
    }

    let result;
    if (config.AI_PROVIDER === "bedrock") {
      const plainTools = createPlainClinicTools(clinicService, session);
      let systemPrompt = buildAanyaSystemPrompt(session.language);

      // Inject collected caller details so Aanya never forgets name/phone/booking across turns or language switches
      const knownLines = [
        `Caller Name: ${session.patientName ? session.patientName : "NOT YET PROVIDED"}`,
        `Caller Phone: ${session.phone ? session.phone : "NOT YET PROVIDED"}`,
        session.age ? `Caller Age: ${session.age}` : null,
        session.symptoms ? `Reported Symptoms: ${session.symptoms}` : null,
        session.bookingId
          ? `Active Confirmed Booking: ${session.bookingId} (YOU MUST call cancelBooking before saying it is cancelled, and call rescheduleBooking before saying it is rescheduled)`
          : null,
        session.offeredSlots?.length
          ? `Recently Offered Slots (internal IDs for tool calls only, NEVER speak these IDs): ${session.offeredSlots
              .map((s) => `${s.doctorName} ${s.date} ${s.displayTime} -> slotId="${s.slotId}"`)
              .join(" | ")}`
          : null,
      ].filter(Boolean);
      systemPrompt += `\n\nKNOWN CALLER DETAILS (DO NOT RE-ASK FOR PROVIDED VALUES):\n${knownLines.map((l) => `- ${l}`).join("\n")}`;

      const hasOppositeHistory = session.messages.slice(0, -1).some((m) =>
        session.language === "en-IN"
          ? /[\u0900-\u097F]/.test(m.text || "")
          : /[a-zA-Z]{4,}/.test(m.text || "")
      );
      if ((prevLanguage && prevLanguage !== session.language) || hasOppositeHistory) {
        systemPrompt +=
          session.language === "hi-IN"
            ? "\n\nCRITICAL LANGUAGE OVERRIDE: Earlier turns contain another language. You MUST reply ONLY in Hindi (Devanagari script) right now. Do NOT use English sentences."
            : "\n\nCRITICAL LANGUAGE OVERRIDE: Earlier turns contain Hindi or another language. You MUST reply ONLY in Indian English right now. Do NOT output any Devanagari/Hindi words.";
      }
      result = await runAgent({
        messages: session.messages,
        tools: plainTools,
        systemPrompt,
        onSentence,
        onToolStart,
        cancelSignal,
        bedrockClientFactory,
      });
    } else {
      result = await handleMockTurn(session, cleanMessage, { onToolStart });
    }

    const agentMs = Math.max(1, Math.round(performance.now() - agentStart));
    const cleanReply = sanitizeSpokenText(result.reply);
    session.messages.push({ role: "assistant", text: cleanReply });

    // Save latest findSlots results in session for reliable follow-up bookSlot / rescheduleBooking
    const latestFind = [...(result.toolCalls || [])]
      .reverse()
      .find((t) => t.tool === "findSlots" && Array.isArray(t.result?.availableSlots));
    if (latestFind?.result?.availableSlots?.length) {
      session.offeredSlots = latestFind.result.availableSlots.slice(0, 4);
    }

    // Ensure cancelledBooking is always populated if cancelBooking succeeded inside toolCalls
    if (!result.cancelledBooking) {
      const cancelCall = [...(result.toolCalls || [])]
        .reverse()
        .find((t) => t.tool === "cancelBooking" && t.result?.success && t.result?.booking);
      if (cancelCall) {
        result.cancelledBooking = cancelCall.result.booking;
      }
    }

    // Grounding safety net: if the caller requested cancellation in this turn OR an earlier turn
    // (e.g. asked to cancel, then provided name/phone on the next turn) and Aanya claimed it was
    // cancelled without calling cancelBooking, execute the real atomic cancel so DB & UI stay truthful.
    const userAskedToCancel = session.messages
      .slice(-6)
      .some(
        (m) =>
          m.role === "user" &&
          /\b(cancel|cancellation)\b|कैंसिल|रद्द/i.test(m.text || "")
      );
    const replyClaimedCancelled =
      /\b(?:successfully\s+cancel(?:l)?ed|has\s+been\s+cancel(?:l)?ed|is\s+now\s+cancel(?:l)?ed|appointment\s+(?:is\s+)?cancel(?:l)?ed|booking\s+(?:is\s+)?cancel(?:l)?ed)\b|रद्द\s+कर\s+दिया|रद्द\s+हो\s+गया|कैंसिल\s+हो\s+गया|कैंसिल\s+कर\s+दिया/i.test(
        cleanReply
      );

    if (
      !result.cancelledBooking &&
      !result.escalated &&
      userAskedToCancel &&
      replyClaimedCancelled
    ) {
      const forcedCancel = await clinicService.cancelAppointment({
        bookingId: session.bookingId || undefined,
        phone: session.phone || undefined,
        patientName: session.patientName || undefined,
        reason: cleanMessage,
      });
      if (forcedCancel.success) {
        result.cancelledBooking = forcedCancel.booking;
        result.toolCalls = [
          ...(result.toolCalls || []),
          {
            tool: "cancelBooking",
            input: { bookingId: forcedCancel.booking?.bookingId || session.bookingId },
            result: forcedCancel,
          },
        ];
      }
    }

    // System-enforced CallLogs outcome (Hard Rule / Phase 5)
    let systemOutcome = "IN_PROGRESS";
    if (result.escalated) {
      systemOutcome = "EMERGENCY";
    } else if (result.cancelledBooking?.bookingId) {
      systemOutcome = "CANCELLED";
    } else if (result.rescheduledBooking?.bookingId) {
      systemOutcome = "RESCHEDULED";
    } else if (result.booking?.bookingId) {
      systemOutcome = "BOOKED";
    }

    const activeBookingRecord =
      result.rescheduledBooking || result.booking || null;

    if (result.booking) {
      const translation = await translateSymptomToEnglish(
        result.booking.symptomsSummary || session.symptoms,
        session.language
      );
      if (translation.translatedText) {
        result.booking.translatedSymptoms = translation.translatedText;
      }
      void scheduleBookingReminder(result.booking);
      eventBus.emitEvent("booking_confirmed", result.booking);
    }

    if (result.cancelledBooking) {
      session.bookingId = null;
      eventBus.emitEvent("booking_cancelled", result.cancelledBooking);
    }

    if (result.rescheduledBooking) {
      session.bookingId = result.rescheduledBooking.bookingId;
      void scheduleBookingReminder(result.rescheduledBooking);
      eventBus.emitEvent("booking_rescheduled", result.rescheduledBooking);
    }

    if (
      activeBookingRecord ||
      result.cancelledBooking ||
      result.escalated
    ) {
      clinicService.upsertActiveCall({
        callId: session.callId,
        callerName:
          session.patientName ||
          activeBookingRecord?.patientName ||
          result.cancelledBooking?.patientName ||
          "Caller",
        language: session.language,
        status: result.escalated ? "ESCALATED" : "COMPLETED",
        stage: result.escalated
          ? "escalated"
          : result.cancelledBooking
          ? "cancelled"
          : result.rescheduledBooking
          ? "rescheduled"
          : "booked",
      });

      await clinicService.logCall({
        callId: session.callId,
        callerName:
          session.patientName ||
          activeBookingRecord?.patientName ||
          result.cancelledBooking?.patientName ||
          "Caller",
        callerAge: session.age,
        phone:
          session.phone ||
          activeBookingRecord?.phone ||
          result.cancelledBooking?.phone ||
          "Not provided",
        symptoms: session.symptoms || cleanMessage,
        summary: result.cancelledBooking
          ? `Cancelled ${result.cancelledBooking.doctorName} booking (${result.cancelledBooking.bookingId}).`
          : result.rescheduledBooking
          ? `Rescheduled ${result.rescheduledBooking.doctorName} to ${result.rescheduledBooking.displayTime} (${result.rescheduledBooking.bookingId}).`
          : result.booking
          ? `Booked ${result.booking.doctorName} at ${result.booking.displayTime} (${result.booking.bookingId}).`
          : `Escalated emergency.`,
        doctorBrief:
          activeBookingRecord?.doctorBrief ||
          result.cancelledBooking?.doctorBrief ||
          "",
        bookingId:
          activeBookingRecord?.bookingId ||
          result.cancelledBooking?.bookingId ||
          null,
        outcome: systemOutcome,
        isEmergency: Boolean(result.escalated),
        redFlag: { triggered: Boolean(result.escalated), category: null },
        timings: { sttMs, agentMs, pollyMs: 0 },
        transcript: session.messages,
        language: session.language,
      });

      eventBus.emitEvent("call_ended", {
        callId: session.callId,
        outcome: systemOutcome,
      });
    }

    return {
      sessionId: sid,
      provider: config.AI_PROVIDER,
      agentMode: result.adapter || config.AGENT_MODE,
      language: session.language,
      ...result,
      booking: activeBookingRecord || undefined,
      cancelledBooking: result.cancelledBooking || undefined,
      rescheduledBooking: result.rescheduledBooking || undefined,
      reply: cleanReply,
      safetyCheck: {
        status: result.escalated ? "emergency" : "clear",
        triggered: Boolean(result.escalated),
        category: result.escalated ? "medical_emergency" : null,
        matchedTerm: null,
        matchedTriggers: [],
      },
      telemetry: { sttMs, agentMs, llmMs: agentMs, ttsMs: 0, pollyMs: 0 },
    };
  }

  return { processChat };
}
