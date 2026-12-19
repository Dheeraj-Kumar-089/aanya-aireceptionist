// backend/ai/mockBedrock.js
const { checkAvailability } = require("./tools/checkAvailability");
const { getTodayIST } = require("./data/mockClinic");

const POSITIVE_SYMPTOMS = [
  "fever",
  "cold",
  "flu",
  "infection",
  "blood pressure",
  "bp",
  "diabetes",
  "weakness",
  "cough",
  "asthma",
  "wheezing",
  "congestion",
];

function extractTextFromHistory(history = []) {
  return history
    .filter((m) => m.role === "user")
    .flatMap((m) => m.content || [])
    .map((block) => block.text || "")
    .join(" ")
    .toLowerCase();
}

function getLastAssistantText(history = []) {
  const last = [...history].reverse().find((m) => m.role === "assistant");
  if (!last) return "";
  return (last.content || [])
    .map((block) => block.text || "")
    .join(" ")
    .toLowerCase();
}

function nextSundayISO() {
  const [y, m, d] = getTodayIST().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const daysUntilSunday = (7 - dt.getUTCDay()) % 7 || 7;
  dt.setUTCDate(dt.getUTCDate() + daysUntilSunday);
  return dt.toISOString().slice(0, 10);
}

function extractDate(lowerText) {
  const isoMatch = lowerText.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (isoMatch) return isoMatch[0];
  if (/\btomorrow\b/.test(lowerText)) return "tomorrow";
  if (/\bsunday\b/.test(lowerText)) return nextSundayISO();
  return "today";
}

function extractToolInput(currentLower, combinedLower) {
  const input = { date: extractDate(currentLower) };

  if (/\b(ambuj|garg)\b/.test(combinedLower)) {
    input.doctorName = "Dr. Ambuj Garg";
  } else if (/\b(neeraj|jain)\b/.test(combinedLower)) {
    input.doctorName = "Dr. Neeraj Jain";
  } else if (/\b(pulmonology|pulmonologist)\b/.test(combinedLower)) {
    input.department = "Pulmonology";
  } else if (/\b(general medicine|general physician|physician)\b/.test(combinedLower)) {
    input.department = "General Medicine";
  }

  const matchedSymptoms = POSITIVE_SYMPTOMS.filter((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(combinedLower);
  });

  if (matchedSymptoms.length > 0) {
    input.symptom = matchedSymptoms.join(" ");
  }

  return input;
}

function formatSlotsReply(result) {
  if (!result.ok) {
    return "I could not understand that date—could you share a date like today, tomorrow, or YYYY-MM-DD?";
  }
  if (result.clinicClosed) {
    return `Our clinic is closed on Sundays, and we reopen on ${result.nextOpenDate} from 10:30 AM to 6:00 PM IST. Would you like me to check slots for that day instead?`;
  }
  if (!result.availableSlots || result.availableSlots.length === 0) {
    return `I don't see any open slots on ${result.date}. Would you like to check another day?`;
  }

  const byDoctor = new Map();
  for (const slot of result.availableSlots) {
    if (!byDoctor.has(slot.doctorName)) {
      byDoctor.set(slot.doctorName, []);
    }
    byDoctor.get(slot.doctorName).push(slot.displayTime);
  }

  const parts = [];
  for (const [docName, times] of byDoctor.entries()) {
    parts.push(`${docName} at ${times.join(" and ")}`);
  }

  return `On ${result.date}, I have openings with ${parts.join(", and ")}. Which doctor and time would you prefer?`;
}

async function runMockAnaya({ history = [], message }) {
  const lower = String(message).trim().toLowerCase();
  const combinedLower = `${extractTextFromHistory(history)} ${lower}`.trim();
  const lastAssistant = getLastAssistantText(history);

  let reply = "";
  let toolUsed = null;
  let toolInput = null;
  let slots = [];

  const askedToCheckSlots =
    lastAssistant.includes("open doctor slots") || lastAssistant.includes("check slots");
  const isAffirmative = /\b(yes|yeah|yep|sure|okay|ok|please do|go ahead)\b/.test(lower);
  const wantsSlots =
    /\b(slot|slots|availability|available|appointment|book|booking|schedule|timing|timings|check|today|tomorrow|sunday|see a doctor)\b/.test(
      lower
    ) ||
    /\bdr\.?\s*(ambuj|garg|neeraj|jain)\b/.test(lower) ||
    (askedToCheckSlots && isAffirmative);

  if (/\b(hindi|hinglish)\b/.test(lower)) {
    reply =
      "I can currently assist in English only—I'm happy to guide you step by step. How can I help with your clinic visit today?";
  } else if (
    /\b(human|real person|reception|front desk|staff|speak to someone|talk to someone)\b/.test(lower)
  ) {
    reply =
      "Of course—I cannot transfer calls directly from here, but you can reach our front desk staff at 011-0000-0000 (Monday to Saturday, 10:30 AM to 6:00 PM IST).";
  } else if (/\b(cancel|never mind|nevermind|changed my mind|change my mind|not anymore)\b/.test(lower)) {
    reply =
      "No problem at all—I won't hold any slot for you right now. Let me know if there's anything else I can help with today.";
  } else if (
    /\b(diagnos|medicine|tablet|dosage|prescription|surgery|insurance|tpa|icu|admit|admission)\b/.test(lower)
  ) {
    reply =
      "I cannot provide diagnoses, medication advice, or admission and insurance details, so please call our reception desk at 011-0000-0000 for staff assistance.";
  } else if (wantsSlots) {
    toolInput = extractToolInput(lower, combinedLower);
    const result = await checkAvailability(toolInput);
    toolUsed = "check_availability";
    slots = result.availableSlots || [];
    reply = formatSlotsReply(result);
  } else if (POSITIVE_SYMPTOMS.some((kw) => new RegExp(`\\b${kw}\\b`, "i").test(lower))) {
    reply =
      "I'm sorry you're feeling unwell—are you having any chest pain or trouble breathing, or would you like me to check open doctor slots for today?";
  } else if (/\b(hi|hello|hey|namaste|good morning|good afternoon|good evening)\b/.test(lower)) {
    reply =
      "Hello, thank you for calling Anaya Winter Care Clinic. This is Anaya—how can I help you today?";
  } else {
    reply =
      "I'd be happy to help you book a visit or answer clinic questions. What symptoms are you experiencing, or which doctor would you like to see?";
  }

  const updatedMessages = [
    ...history,
    { role: "user", content: [{ text: message }] },
    { role: "assistant", content: [{ text: reply }] },
  ];

  return {
    reply,
    toolUsed,
    toolInput,
    slots,
    updatedMessages,
    mode: "mock",
  };
}

module.exports = { runMockAnaya };