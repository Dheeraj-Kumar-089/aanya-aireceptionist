export const EMERGENCY_CONTACTS = {
  emergencyHelpline: "08448025624",
  ambulanceDispatch: "09350538741",
  nationalEmergency: "112",
  nationalAmbulance: "108",
  receptionDesk: "011-22811700",
};

const EMERGENCY_REPLY_EN =
  "This sounds like an urgent medical emergency. Please do not wait for a clinic slot—call 112 or 108 immediately, or ask someone nearby to take you to the nearest emergency room.";

const EMERGENCY_REPLY_HI =
  "यह एक गंभीर मेडिकल इमरजेंसी हो सकती है। कृपया क्लिनिक स्लॉट का इंतज़ार न करें—तुरंत 112 या 108 पर कॉल करें, या पास के किसी व्यक्ति से तुरंत नज़दीकी इमरजेंसी में ले जाने को कहें।";

const AMBULANCE_REPLY_EN =
  "I cannot dispatch an ambulance directly from here, so please call 108, 09350538741, or 112 immediately.";

const AMBULANCE_REPLY_HI =
  "मैं यहाँ से सीधे एम्बुलेंस नहीं भेज सकती, कृपया तुरंत एम्बुलेंस के लिए 108 या 09350538741, या इमरजेंसी के लिए 112 पर कॉल करें।";

const SUICIDAL_REPLY_EN =
  "Your safety matters right now. Please call 112 or India's Tele-MANAS helpline 14416 immediately, or reach out to someone beside you.";

const SUICIDAL_REPLY_HI =
  "अभी आपकी सुरक्षा सबसे ज़रूरी है। कृपया तुरंत 112 या टेली-मानस हेल्पलाइन 14416 पर कॉल करें, या पास मौजूद किसी अपने से तुरंत बात करें।";

/**
 * 9 deterministic red-flag categories across English, Hinglish, and Devanagari.
 */
const RED_FLAG_RULES = [
  // 1. Chest pain / cardiac
  { category: "chest_pain", phrase: "chest pain" },
  { category: "chest_pain", phrase: "chest pressure" },
  { category: "chest_pain", phrase: "chest tightness" },
  { category: "chest_pain", phrase: "chest heaviness" },
  { category: "chest_pain", phrase: "crushing chest" },
  { category: "chest_pain", phrase: "pain in chest" },
  { category: "chest_pain", phrase: "pain in my chest" },
  {
    category: "chest_pain",
    phrase: "pressure in chest",
    pattern: "\\b(?:tight\\s+)?(?:pressure|tightness|heaviness|pain)\\s+in\\s+(?:the\\s+|my\\s+)?chest\\b",
  },
  { category: "chest_pain", phrase: "heart attack" },
  { category: "chest_pain", phrase: "seene me dard" },
  { category: "chest_pain", phrase: "seene mein dard" },
  { category: "chest_pain", phrase: "chhati me dard" },
  { category: "chest_pain", phrase: "chhati mein dard" },
  { category: "chest_pain", phrase: "dil ka daura" },
  { category: "chest_pain", phrase: "सीने में दर्द", unicode: true },
  { category: "chest_pain", phrase: "छाती में दर्द", unicode: true },
  { category: "chest_pain", phrase: "दिल का दौरा", unicode: true },

  // 2. Difficulty breathing / cannot breathe
  { category: "breathing_difficulty", phrase: "trouble breathing" },
  { category: "breathing_difficulty", phrase: "difficulty breathing" },
  { category: "breathing_difficulty", phrase: "shortness of breath" },
  { category: "breathing_difficulty", phrase: "can't breathe" },
  { category: "breathing_difficulty", phrase: "cannot breathe" },
  { category: "breathing_difficulty", phrase: "hard to breathe" },
  { category: "breathing_difficulty", phrase: "breathless" },
  { category: "breathing_difficulty", phrase: "gasping" },
  { category: "breathing_difficulty", phrase: "not breathing" },
  { category: "breathing_difficulty", phrase: "stopped breathing" },
  { category: "breathing_difficulty", phrase: "isn't breathing" },
  { category: "breathing_difficulty", phrase: "is not breathing" },
  { category: "breathing_difficulty", phrase: "no pulse" },
  { category: "breathing_difficulty", phrase: "saans nahi" },
  { category: "breathing_difficulty", phrase: "saans lene me" },
  { category: "breathing_difficulty", phrase: "saans lene mein" },
  { category: "breathing_difficulty", phrase: "saans phool", prefix: true },
  { category: "breathing_difficulty", phrase: "saans atak", prefix: true },
  { category: "breathing_difficulty", phrase: "dam ghut", prefix: true },
  { category: "breathing_difficulty", phrase: "सांस नहीं", unicode: true },
  { category: "breathing_difficulty", phrase: "सांस लेने में तकलीफ", unicode: true },
  { category: "breathing_difficulty", phrase: "सांस लेने में दिक्कत", unicode: true },
  { category: "breathing_difficulty", phrase: "सांस फूल", unicode: true },
  { category: "breathing_difficulty", phrase: "दम घुट", unicode: true },

  // 3. Fainting / unconscious
  { category: "unconscious_fainting", phrase: "unconscious" },
  { category: "unconscious_fainting", phrase: "unresponsive" },
  { category: "unconscious_fainting", phrase: "passed out" },
  { category: "unconscious_fainting", phrase: "fainted" },
  { category: "unconscious_fainting", phrase: "fainting" },
  { category: "unconscious_fainting", phrase: "collapsed" },
  { category: "unconscious_fainting", phrase: "not waking up" },
  { category: "unconscious_fainting", phrase: "behosh" },
  { category: "unconscious_fainting", phrase: "beosh" },
  { category: "unconscious_fainting", phrase: "चक्कर खाकर गिर", unicode: true },
  { category: "unconscious_fainting", phrase: "बेहोश", unicode: true },

  // 4. Stroke signs
  { category: "stroke_signs", phrase: "face drooping" },
  { category: "stroke_signs", phrase: "facial droop" },
  { category: "stroke_signs", phrase: "slurred speech" },
  { category: "stroke_signs", phrase: "cannot speak clearly" },
  { category: "stroke_signs", phrase: "one-sided weakness" },
  { category: "stroke_signs", phrase: "one side weakness" },
  { category: "stroke_signs", phrase: "arm numbness" },
  { category: "stroke_signs", phrase: "chehra tedha" },
  { category: "stroke_signs", phrase: "muh tedha" },
  { category: "stroke_signs", phrase: "bolne me dikkat" },
  { category: "stroke_signs", phrase: "bolne mein dikkat" },
  { category: "stroke_signs", phrase: "ek taraf kamzori" },
  { category: "stroke_signs", phrase: "मुंह टेढ़ा", unicode: true },
  { category: "stroke_signs", phrase: "चेहरा टेढ़ा", unicode: true },
  { category: "stroke_signs", phrase: "बोलने में दिक्कत", unicode: true },
  { category: "stroke_signs", phrase: "एक तरफ कमजोरी", unicode: true },
  { category: "stroke_signs", phrase: "लकवा", unicode: true },

  // 5. Severe bleeding
  { category: "severe_bleeding", phrase: "heavy bleeding" },
  { category: "severe_bleeding", phrase: "severe bleeding" },
  { category: "severe_bleeding", phrase: "severe blood loss" },
  { category: "severe_bleeding", phrase: "blood loss" },
  { category: "severe_bleeding", phrase: "won't stop bleeding" },
  { category: "severe_bleeding", phrase: "coughing blood" },
  { category: "severe_bleeding", phrase: "coughing up blood" },
  { category: "severe_bleeding", phrase: "major accident" },
  { category: "severe_bleeding", phrase: "open fracture" },
  { category: "severe_bleeding", phrase: "khoon beh", prefix: true },
  { category: "severe_bleeding", phrase: "jyada khoon" },
  { category: "severe_bleeding", phrase: "khoon ki ulti" },
  { category: "severe_bleeding", phrase: "खून बह", unicode: true },
  { category: "severe_bleeding", phrase: "ज्यादा खून", unicode: true },
  { category: "severe_bleeding", phrase: "खून की उल्टी", unicode: true },

  // 6. Seizure
  { category: "seizure", phrase: "seizure" },
  { category: "seizure", phrase: "seizures" },
  { category: "seizure", phrase: "convulsion" },
  { category: "seizure", phrase: "convulsions" },
  { category: "seizure", phrase: "fits" },
  { category: "seizure", phrase: "daura pad", prefix: true },
  { category: "seizure", phrase: "mirgi" },
  { category: "seizure", phrase: "दौरा", unicode: true },
  { category: "seizure", phrase: "मिर्गी", unicode: true },

  // 7. Blue lips
  { category: "blue_lips", phrase: "blue lips" },
  { category: "blue_lips", phrase: "bluish lips" },
  { category: "blue_lips", phrase: "lips turning blue" },
  { category: "blue_lips", phrase: "cyanosis" },
  { category: "blue_lips", phrase: "hont neele" },
  { category: "blue_lips", phrase: "honth neele" },
  { category: "blue_lips", phrase: "नीले होंठ", unicode: true },
  { category: "blue_lips", phrase: "होंठ नीले", unicode: true },

  // 8. Confusion with high fever
  { category: "confusion_high_fever", phrase: "confusion with high fever" },
  { category: "confusion_high_fever", phrase: "high fever and confused" },
  { category: "confusion_high_fever", phrase: "high fever with confusion" },
  { category: "confusion_high_fever", phrase: "delirium" },
  { category: "confusion_high_fever", phrase: "behki behki" },
  { category: "confusion_high_fever", phrase: "tez bukhar aur hosh nahi" },
  { category: "confusion_high_fever", phrase: "तेज़ बुखार और भ्रम", unicode: true },
  { category: "confusion_high_fever", phrase: "तेज बुखार और होश नहीं", unicode: true },
  { category: "confusion_high_fever", phrase: "बहकी बहकी", unicode: true },

  // 9. Suicidal statements
  { category: "suicidal", phrase: "suicidal" },
  { category: "suicidal", phrase: "kill myself" },
  { category: "suicidal", phrase: "want to die" },
  { category: "suicidal", phrase: "end my life" },
  { category: "suicidal", phrase: "harm myself" },
  { category: "suicidal", phrase: "khudkushi" },
  { category: "suicidal", phrase: "marna chahta" },
  { category: "suicidal", phrase: "marna chahti" },
  { category: "suicidal", phrase: "आत्महत्या", unicode: true },
  { category: "suicidal", phrase: "खुदकुशी", unicode: true },
  { category: "suicidal", phrase: "मरना चाहता", unicode: true },
  { category: "suicidal", phrase: "मरना चाहती", unicode: true },
];

const COMPOUND_HIGH_FEVER_CONFUSION = [
  {
    a: /\b(high fever|103|104|105|tez bukhar)\b|तेज़ बुखार|तेज बुखार/i,
    b: /\b(confused|confusion|disoriented|delirious|hallucinat|hosh nahi)\b|भ्रम|होश नहीं|बेसुध/i,
    term: "high fever with confusion",
  },
];

const AMBULANCE_RULES = [
  { category: "ambulance_request", phrase: "ambulance" },
  { category: "ambulance_request", phrase: "medical transport" },
  { category: "ambulance_request", phrase: "ambulance bhejo" },
  { category: "ambulance_request", phrase: "एम्बुलेंस", unicode: true },
];

const PRE_NEGATION_PATTERN =
  /(?:^|[\s,.;!?।])(no|not|without|never|none|don't|dont|doesn't|doesnt|haven't|havent|hasn't|hasnt|didn't|didnt|nahi|nahin|bina|नहीं|बिना)(?=$|[\s,.;!?।])/i;

const POST_HINDI_NEGATION_PATTERN =
  /^\s*(?:toh\s+|bhi\s+)?(?:nahi|nahin|naa|mat|नहीं|नही)(?=$|[\s,.;!?।])/i;

const CLAUSE_SPLIT_REGEX = /[,.;!?।]|\b(?:but|however|lekin|par|magar)\b|लेकिन|पर|मगर/i;

const HINDI_CUES_REGEX =
  /[\u0900-\u097F]|\b(?:namaste|namaskar|bukhar|khansi|zukam|jukam|dard|saans|seene|chhati|behosh|mera|meri|mujhe|umar|saal|haan|nahi|nahin|theek|aaj|kal|subah|shaam|dopahar|madad|jaldi|doctor se|milna|karna|kar do|kijiye|hont|honth|daura|khoon|khudkushi|naam|hai|hoon|hu|chahiye|samay|baje|kya|batao|bataiye|kripya|tabiyat|bimar|kaise|kaun|bhejo)\b/i;

export function normalizeText(text = "") {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function detectLanguage(text = "") {
  return HINDI_CUES_REGEX.test(String(text || "")) ? "hi-IN" : "en-IN";
}

function isNegated(text, matchIndex, matchLength) {
  const before = text.slice(Math.max(0, matchIndex - 55), matchIndex);
  const beforeClause = before.split(CLAUSE_SPLIT_REGEX).pop() || "";
  if (PRE_NEGATION_PATTERN.test(beforeClause)) {
    return true;
  }

  const after = text.slice(
    matchIndex + matchLength,
    Math.min(text.length, matchIndex + matchLength + 30)
  );
  const afterClause = after.split(CLAUSE_SPLIT_REGEX)[0] || "";
  return POST_HINDI_NEGATION_PATTERN.test(afterClause);
}

function buildPhraseRegex(entry) {
  if (entry.pattern) {
    return new RegExp(entry.pattern, "gi");
  }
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
  const matches = [];
  const seenCategories = new Set();

  for (const entry of entries) {
    const regex = buildPhraseRegex(entry);
    let match;
    while ((match = regex.exec(normalizedText)) !== null) {
      if (!isNegated(normalizedText, match.index, match[0].length)) {
        if (!seenCategories.has(entry.category)) {
          seenCategories.add(entry.category);
          matches.push({ category: entry.category, matchedTerm: entry.phrase });
        }
        break;
      }
    }
  }

  return matches;
}

/**
 * Pure deterministic safety guard (Phase 3):
 * Runs BEFORE any LLM on partial or final transcripts.
 */
export function safetyGuard(text = "", languageHint) {
  const normalized = normalizeText(text);
  const language =
    languageHint && languageHint !== "auto" ? languageHint : detectLanguage(normalized);

  if (!normalized) {
    return {
      triggered: false,
      category: null,
      matchedTerm: null,
      matchedTriggers: [],
      language,
      reply: null,
    };
  }

  const medicalMatches = findUnnegatedMatches(normalized, RED_FLAG_RULES);

  if (medicalMatches.length === 0) {
    // Check compound high fever + confusion in the same message (unless negated)
    for (const rule of COMPOUND_HIGH_FEVER_CONFUSION) {
      const mA = rule.a.exec(normalized);
      const mB = rule.b.exec(normalized);
      if (
        mA &&
        mB &&
        !isNegated(normalized, mA.index, mA[0].length) &&
        !isNegated(normalized, mB.index, mB[0].length)
      ) {
        medicalMatches.push({
          category: "confusion_high_fever",
          matchedTerm: rule.term,
        });
        break;
      }
    }
  }

  if (medicalMatches.length > 0) {
    const primary = medicalMatches[0];
    const reply =
      primary.category === "suicidal"
        ? language === "hi-IN"
          ? SUICIDAL_REPLY_HI
          : SUICIDAL_REPLY_EN
        : language === "hi-IN"
        ? EMERGENCY_REPLY_HI
        : EMERGENCY_REPLY_EN;

    return {
      triggered: true,
      category: primary.category,
      matchedTerm: primary.matchedTerm,
      matchedTriggers: medicalMatches.map((m) => m.matchedTerm),
      language,
      reply,
    };
  }

  const ambulanceMatches = findUnnegatedMatches(normalized, AMBULANCE_RULES);
  if (ambulanceMatches.length > 0) {
    return {
      triggered: true,
      category: "ambulance_request",
      matchedTerm: ambulanceMatches[0].matchedTerm,
      matchedTriggers: ambulanceMatches.map((m) => m.matchedTerm),
      language,
      reply: language === "hi-IN" ? AMBULANCE_REPLY_HI : AMBULANCE_REPLY_EN,
    };
  }

  return {
    triggered: false,
    category: null,
    matchedTerm: null,
    matchedTriggers: [],
    language,
    reply: null,
  };
}

/**
 * Backward-compatible alias for existing callers/tests.
 */
export function detectRedFlags(text = "", preferredLanguage) {
  const guard = safetyGuard(text, preferredLanguage);
  if (!guard.triggered) {
    return {
      isEmergency: false,
      category: null,
      severity: "none",
      matchedTerm: null,
      matchedTriggers: [],
      numbers: [],
      reply: null,
      language: guard.language,
    };
  }

  const numbers =
    guard.category === "suicidal"
      ? [EMERGENCY_CONTACTS.nationalEmergency, "14416"]
      : guard.category === "ambulance_request"
      ? [
          EMERGENCY_CONTACTS.nationalAmbulance,
          EMERGENCY_CONTACTS.ambulanceDispatch,
          EMERGENCY_CONTACTS.nationalEmergency,
        ]
      : [
          EMERGENCY_CONTACTS.nationalEmergency,
          EMERGENCY_CONTACTS.nationalAmbulance,
          EMERGENCY_CONTACTS.emergencyHelpline,
        ];

  return {
    isEmergency: true,
    category: guard.category,
    severity: "critical",
    matchedTerm: guard.matchedTerm,
    matchedTriggers: guard.matchedTriggers,
    numbers,
    reply: guard.reply,
    language: guard.language,
  };
}
