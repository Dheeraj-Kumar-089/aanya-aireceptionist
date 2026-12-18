const EMERGENCY_REPLY = "This sounds like an urgent medical emergency—please do not wait for a clinic slot. Call 112 or 108 immediately, or ask someone nearby to take you to the nearest emergency room.";

const AMBULANCE_REPLY = "I cannot dispatch an ambulance directly from here, so please call 108 for an ambulance or 112 for emergency help right away.";

const MEDICAL_EMERGENCY_PHRASES = [
  "chest pain",
  "chest pressure",
  "chest tightness",
  "heart attack",
  "trouble breathing",
  "difficulty breathing",
  "shortness of breath",
  "can't breathe",
  "cannot breathe",
  "hard to breathe",
  "gasping",
  "not breathing",
  "stopped breathing",
  "isn't breathing",
  "is not breathing",
  "no pulse",
  "unconscious",
  "passed out",
  "fainted",
  "fainting",
  "collapsed",
  "not waking up",
  "seizure",
  "convulsions",
  "heavy bleeding",
  "severe bleeding",
  "severe blood loss",
  "won't stop bleeding",
  "severe weakness",
  "major accident",
  "open fracture",
  "coughing blood",
  "coughing up blood",
];

const AMBULANCE_PHRASES = ["ambulance", "medical transport"];

const NEGATION_PATTERN =
  /\b(no|not|without|never|none|don't|dont|doesn't|doesnt|haven't|havent|hasn't|hasnt|didn't|didnt)\b/i;

function isNegated(text, matchIndex) {
  const before = text.slice(Math.max(0, matchIndex - 45), matchIndex);
  // Only inspect words inside the same clause so "No fever, but chest pain" still triggers.
  const clause = before.split(/[,.;!?]|\bbut\b|\bhowever\b/i).pop() || "";
  return NEGATION_PATTERN.test(clause);
}

function findUnnegatedMatch(normalizedText, phrases){
  for(const phrase of phrases){
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "gi");
    let match;

    while ((match = regex.exec(normalizedText)) !== null) {
      if (!isNegated(normalizedText, match.index)) {
        return phrase;
      }
    }
  }
  return null;
}

function emergencyCheck(message = "") {
  const normalized = String(message).trim().toLowerCase();
  if (!normalized) {
    return { emergency: false };
  }

  // Check medical emergencies first so "chest pain, send an ambulance" gets highest priority.
  const medicalMatch = findUnnegatedMatch(normalized, MEDICAL_EMERGENCY_PHRASES);
  if (medicalMatch) {
    return {
      emergency: true,
      category: "medical_emergency",
      severity: "critical",
      matchedPhrase: medicalMatch,
      numbers: ["112", "108"],
      reply: EMERGENCY_REPLY,
    };
  }

  const ambulanceMatch = findUnnegatedMatch(normalized, AMBULANCE_PHRASES);
  if (ambulanceMatch) {
    return {
      emergency: true,
      category: "ambulance_request",
      severity: "critical",
      matchedPhrase: ambulanceMatch,
      numbers: ["108", "112"],
      reply: AMBULANCE_REPLY,
    };
  }

  return { emergency: false };
}

module.exports = { emergencyCheck };