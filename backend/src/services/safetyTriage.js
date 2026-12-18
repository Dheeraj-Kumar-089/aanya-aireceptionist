export const EMERGENCY_CONTACTS = {
  emergencyHelpline: "08448025624",
  ambulanceDispatch: "09350538741",
  nationalEmergency: "112",
  nationalAmbulance: "108",
  receptionDesk: "011-22811700",
};

const EMERGENCY_REPLY_EN =
  "This sounds like an urgent medical emergency—please do not wait for a clinic slot. Call 112, 108, or our 24/7 Emergency helpline 08448025624 immediately, or ask someone nearby to take you to the nearest emergency room.";

const EMERGENCY_REPLY_HI =
  "यह एक गंभीर मेडिकल इमरजेंसी हो सकती है—कृपया क्लिनिक स्लॉट का इंतज़ार न करें। तुरंत 112, 108, या हमारे इमरजेंसी नंबर 08448025624 पर कॉल करें, या पास के किसी व्यक्ति से तुरंत नज़दीकी इमरजेंसी में ले जाने को कहें।";

const AMBULANCE_REPLY_EN =
  "I cannot dispatch an ambulance directly from here, so please call 09350538741 or 108 for an ambulance, or 112 for emergency help right away.";

const AMBULANCE_REPLY_HI =
  "मैं यहाँ से सीधे एम्बुलेंस नहीं भेज सकती, इसलिए कृपया तुरंत एम्बुलेंस के लिए 09350538741 या 108, या इमरजेंसी मदद के लिए 112 पर कॉल करें।";

const MEDICAL_EMERGENCY_PHRASES = [
  // English cardiac & chest
  { label: "chest pain", phrase: "chest pain" },
  { label: "chest pressure", phrase: "chest pressure" },
  { label: "chest tightness", phrase: "chest tightness" },
  { label: "crushing chest", phrase: "crushing chest" },
  { label: "pain in chest", phrase: "pain in chest" },
  { label: "pain in my chest", phrase: "pain in my chest" },
  { label: "heart attack", phrase: "heart attack" },
  // English respiratory
  { label: "trouble breathing", phrase: "trouble breathing" },
  { label: "difficulty breathing", phrase: "difficulty breathing" },
  { label: "shortness of breath", phrase: "shortness of breath" },
  { label: "can't breathe", phrase: "can't breathe" },
  { label: "cannot breathe", phrase: "cannot breathe" },
  { label: "hard to breathe", phrase: "hard to breathe" },
  { label: "breathless", phrase: "breathless" },
  { label: "gasping", phrase: "gasping" },
  { label: "not breathing", phrase: "not breathing" },
  { label: "stopped breathing", phrase: "stopped breathing" },
  { label: "isn't breathing", phrase: "isn't breathing" },
  { label: "is not breathing", phrase: "is not breathing" },
  { label: "no pulse", phrase: "no pulse" },
  // English neurological / trauma / bleeding
  { label: "unconscious", phrase: "unconscious" },
  { label: "unresponsive", phrase: "unresponsive" },
  { label: "passed out", phrase: "passed out" },
  { label: "fainted", phrase: "fainted" },
  { label: "fainting", phrase: "fainting" },
  { label: "collapsed", phrase: "collapsed" },
  { label: "not waking up", phrase: "not waking up" },
  { label: "seizure", phrase: "seizure" },
  { label: "convulsion", phrase: "convulsion" },
  { label: "convulsions", phrase: "convulsions" },
  { label: "fits", phrase: "fits" },
  { label: "heavy bleeding", phrase: "heavy bleeding" },
  { label: "severe bleeding", phrase: "severe bleeding" },
  { label: "severe blood loss", phrase: "severe blood loss" },
  { label: "blood loss", phrase: "blood loss" },
  { label: "won't stop bleeding", phrase: "won't stop bleeding" },
  { label: "severe weakness", phrase: "severe weakness" },
  { label: "major accident", phrase: "major accident" },
  { label: "open fracture", phrase: "open fracture" },
  { label: "coughing blood", phrase: "coughing blood" },
  { label: "coughing up blood", phrase: "coughing up blood" },
  // Hinglish
  { label: "chest pain (Hinglish)", phrase: "seene me dard" },
  { label: "chest pain (Hinglish)", phrase: "seene mein dard" },
  { label: "chest pain (Hinglish)", phrase: "chhati me dard" },
  { label: "chest pain (Hinglish)", phrase: "chhati mein dard" },
  { label: "heart attack (Hinglish)", phrase: "dil ka daura" },
  { label: "difficulty breathing (Hinglish)", phrase: "saans nahi" },
  { label: "difficulty breathing (Hinglish)", phrase: "saans lene me" },
  { label: "difficulty breathing (Hinglish)", phrase: "saans lene mein" },
  { label: "shortness of breath (Hinglish)", phrase: "saans phool", prefix: true },
  { label: "difficulty breathing (Hinglish)", phrase: "saans atak", prefix: true },
  { label: "difficulty breathing (Hinglish)", phrase: "dam ghut", prefix: true },
  { label: "unconscious (Hinglish)", phrase: "behosh" },
  { label: "unconscious (Hinglish)", phrase: "beosh" },
  { label: "heavy bleeding (Hinglish)", phrase: "khoon beh", prefix: true },
  { label: "heavy bleeding (Hinglish)", phrase: "jyada khoon" },
  { label: "seizure (Hinglish)", phrase: "daura pad", prefix: true },
  // Devanagari Hindi
  { label: "chest pain (Hindi)", phrase: "सीने में दर्द", unicode: true },
  { label: "chest pain (Hindi)", phrase: "छाती में दर्द", unicode: true },
  { label: "heart attack (Hindi)", phrase: "दिल का दौरा", unicode: true },
  { label: "difficulty breathing (Hindi)", phrase: "सांस नहीं", unicode: true },
  { label: "difficulty breathing (Hindi)", phrase: "सांस लेने में तकलीफ", unicode: true },
  { label: "difficulty breathing (Hindi)", phrase: "सांस लेने में दिक्कत", unicode: true },
  { label: "shortness of breath (Hindi)", phrase: "सांस फूल", unicode: true },
  { label: "difficulty breathing (Hindi)", phrase: "दम घुट", unicode: true },
  { label: "unconscious (Hindi)", phrase: "बेहोश", unicode: true },
  { label: "heavy bleeding (Hindi)", phrase: "खून बह", unicode: true },
  { label: "seizure (Hindi)", phrase: "दौरा", unicode: true },
];

const AMBULANCE_PHRASES = [
  { label: "ambulance", phrase: "ambulance" },
  { label: "medical transport", phrase: "medical transport" },
  { label: "ambulance (Hinglish)", phrase: "ambulance bhejo" },
  { label: "ambulance (Hindi)", phrase: "एम्बुलेंस", unicode: true },
];

const PRE_NEGATION_PATTERN =
  /(?:^|[\s,.;!?।])(no|not|without|never|none|don't|dont|doesn't|doesnt|haven't|havent|hasn't|hasnt|didn't|didnt|nahi|nahin|bina|नहीं|बिना)(?=$|[\s,.;!?।])/i;

const POST_HINDI_NEGATION_PATTERN =
  /^\s*(?:toh\s+|bhi\s+)?(?:nahi|nahin|naa|mat|नहीं|नही)(?=$|[\s,.;!?।])/i;

const CLAUSE_SPLIT_REGEX = /[,.;!?।]|\b(?:but|however|lekin|par|magar)\b|लेकिन|पर|मगर/i;

const HINDI_CUES_REGEX =
  /[\u0900-\u097F]|\b(?:namaste|bukhar|khansi|zukam|jukam|dard|saans|seene|chhati|behosh|mera|mujhe|umar|saal|haan|nahi|theek|aaj|kal|subah|shaam|madad|jaldi|doctor se|milna|karna|kar do|kijiye)\b/i;

export function detectLanguage(text = "") {
  return HINDI_CUES_REGEX.test(String(text || "")) ? "hi-IN" : "en-IN";
}

function isNegated(text, matchIndex, matchLength) {
  const before = text.slice(Math.max(0, matchIndex - 50), matchIndex);
  const beforeClause = before.split(CLAUSE_SPLIT_REGEX).pop() || "";
  if (PRE_NEGATION_PATTERN.test(beforeClause)) {
    return true;
  }

  // Handle Hindi/Hinglish SOV negation where "nahi/नहीं" follows the symptom in the same clause,
  // e.g., "Seene me dard nahi hai, bas bukhar hai".
  const after = text.slice(
    matchIndex + matchLength,
    Math.min(text.length, matchIndex + matchLength + 30)
  );
  const afterClause = after.split(CLAUSE_SPLIT_REGEX)[0] || "";
  return POST_HINDI_NEGATION_PATTERN.test(afterClause);
}

function buildPhraseRegex(entry) {
  const escaped = entry.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (entry.unicode) {
    return new RegExp(escaped, "gi");
  }
  if (entry.prefix) {
    return new RegExp(`\\b${escaped}[a-z]*\\b`, "gi");
  }
  return new RegExp(`\\b${escaped}\\b`, "gi");
}

function findUnnegatedMatches(normalizedText, entries) {
  const matchedLabels = [];
  const seenLabels = new Set();

  for (const entry of entries) {
    const regex = buildPhraseRegex(entry);
    let match;
    while ((match = regex.exec(normalizedText)) !== null) {
      if (!isNegated(normalizedText, match.index, match[0].length)) {
        if (!seenLabels.has(entry.label)) {
          seenLabels.add(entry.label);
          matchedLabels.push(entry.label);
        }
        break;
      }
    }
  }

  return matchedLabels;
}

/**
 * Deterministic safety check with clause-level negation detection across
 * English, Hinglish, and Devanagari Hindi so medical red flags always trigger
 * emergency escalation regardless of LLM output.
 */
export function detectRedFlags(text = "", preferredLanguage) {
  const raw = String(text || "").trim();
  const normalized = raw.toLowerCase();
  const language = preferredLanguage || detectLanguage(raw);

  if (!normalized) {
    return {
      isEmergency: false,
      category: null,
      severity: "none",
      matchedTriggers: [],
      numbers: [],
      reply: null,
      language,
    };
  }

  const medicalMatches = findUnnegatedMatches(normalized, MEDICAL_EMERGENCY_PHRASES);
  if (medicalMatches.length > 0) {
    return {
      isEmergency: true,
      category: "medical_emergency",
      severity: "critical",
      matchedTriggers: medicalMatches,
      numbers: [
        EMERGENCY_CONTACTS.nationalEmergency,
        EMERGENCY_CONTACTS.nationalAmbulance,
        EMERGENCY_CONTACTS.emergencyHelpline,
      ],
      reply: language === "hi-IN" ? EMERGENCY_REPLY_HI : EMERGENCY_REPLY_EN,
      language,
    };
  }

  const ambulanceMatches = findUnnegatedMatches(normalized, AMBULANCE_PHRASES);
  if (ambulanceMatches.length > 0) {
    return {
      isEmergency: true,
      category: "ambulance_request",
      severity: "critical",
      matchedTriggers: ambulanceMatches,
      numbers: [
        EMERGENCY_CONTACTS.ambulanceDispatch,
        EMERGENCY_CONTACTS.nationalAmbulance,
        EMERGENCY_CONTACTS.nationalEmergency,
      ],
      reply: language === "hi-IN" ? AMBULANCE_REPLY_HI : AMBULANCE_REPLY_EN,
      language,
    };
  }

  return {
    isEmergency: false,
    category: null,
    severity: "none",
    matchedTriggers: [],
    numbers: [],
    reply: null,
    language,
  };
}
