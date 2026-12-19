import test from "node:test";
import assert from "node:assert/strict";
import {
  EMERGENCY_CONTACTS,
  detectLanguage,
  detectRedFlags,
  safetyGuard,
} from "../src/services/safetyTriage.js";
import { routeDepartment } from "../src/services/routing.js";

test("safetyGuard covers all 9 red-flag categories across EN, Hinglish, and Devanagari", () => {
  const cases = [
    ["Severe chest pain right now", "chest_pain"],
    ["Mujhe seene me dard hai", "chest_pain"],
    ["सीने में दर्द हो रहा है", "chest_pain"],
    ["I cannot breathe properly", "breathing_difficulty"],
    ["Saans nahi aa rahi", "breathing_difficulty"],
    ["सांस लेने में तकलीफ है", "breathing_difficulty"],
    ["He fainted in the hallway", "unconscious_fainting"],
    ["Woh behosh ho gaya", "unconscious_fainting"],
    ["बेहोश हो गए हैं", "unconscious_fainting"],
    ["Sudden face drooping and slurred speech", "stroke_signs"],
    ["Chehra tedha lag raha hai", "stroke_signs"],
    ["मुंह टेढ़ा हो गया", "stroke_signs"],
    ["Heavy bleeding from arm", "severe_bleeding"],
    ["Jyada khoon beh raha hai", "severe_bleeding"],
    ["खून बह रहा है", "severe_bleeding"],
    ["Having a seizure now", "seizure"],
    ["Unko daura pad raha hai", "seizure"],
    ["दौरा पड़ा है", "seizure"],
    ["His lips are turning blue lips", "blue_lips"],
    ["Hont neele pad rahe hain", "blue_lips"],
    ["होंठ नीले हो गए हैं", "blue_lips"],
    ["High fever and confused since morning", "confusion_high_fever"],
    ["Tez bukhar aur behki behki baatein", "confusion_high_fever"],
    ["तेज़ बुखार और भ्रम हो रहा है", "confusion_high_fever"],
    ["I want to die today", "suicidal"],
    ["Main marna chahta hoon", "suicidal"],
    ["आत्महत्या का मन हो रहा है", "suicidal"],
  ];

  for (const [text, expectedCategory] of cases) {
    const res = safetyGuard(text);
    assert.equal(res.triggered, true, `Expected trigger for: ${text}`);
    assert.equal(res.category, expectedCategory, `Category mismatch for: ${text}`);
    assert.ok(res.matchedTerm);
  }
});

test("safetyGuard detects chest pressure/tightness variants and respects negation (BUG-06)", () => {
  for (const phrase of [
    "I feel tight pressure in my chest",
    "There is pressure in my chest",
    "Having chest heaviness and tightness in the chest",
  ]) {
    const res = safetyGuard(phrase);
    assert.equal(res.triggered, true, `Expected trigger for: ${phrase}`);
    assert.equal(res.category, "chest_pain");
  }

  const negated = safetyGuard("No pressure in my chest, just mild fever");
  assert.equal(negated.triggered, false);

  const secondClause = safetyGuard("No fever, but tight pressure in my chest");
  assert.equal(secondClause.triggered, true);
  assert.equal(secondClause.category, "chest_pain");
});

test("routeDepartment routes winter fever to General Medicine and wheezing/COPD to Pulmonology", () => {
  const gm = routeDepartment("I have fever, sore throat, and body ache");
  assert.equal(gm.department, "General Medicine");
  assert.equal(gm.doctorId, "DOC-AMBUJ");

  const pulm = routeDepartment("Chronic cough and wheezing with COPD history");
  assert.equal(pulm.department, "Pulmonology");
  assert.equal(pulm.doctorId, "DOC-NEERAJ");
});

test("detectRedFlags triggers on English medical emergencies", () => {
  const res = detectRedFlags("I am having severe chest pain and trouble breathing");
  assert.equal(res.isEmergency, true);
  assert.equal(res.category, "chest_pain");
  assert.equal(res.severity, "critical");
  assert.ok(res.matchedTriggers.includes("chest pain"));
  assert.ok(res.numbers.includes(EMERGENCY_CONTACTS.nationalEmergency));
});

test("detectRedFlags respects clause-level English negation", () => {
  const safe = detectRedFlags("No chest pain, just mild fever for 2 days");
  assert.equal(safe.isEmergency, false);
  assert.deepEqual(safe.matchedTriggers, []);

  const stillDanger = detectRedFlags("No fever, but chest pain started an hour ago");
  assert.equal(stillDanger.isEmergency, true);
  assert.ok(stillDanger.matchedTriggers.includes("chest pain"));
});

test("detectRedFlags handles ambulance_request category", () => {
  const res = detectRedFlags("Please send an ambulance right now");
  assert.equal(res.isEmergency, true);
  assert.equal(res.category, "ambulance_request");
  assert.ok(res.reply.includes("09350538741"));
});

test("detectRedFlags detects Hinglish and Devanagari emergencies and negations", () => {
  const hinglishDanger = detectRedFlags("Mujhe seene me dard aur saans nahi aa rahi");
  assert.equal(hinglishDanger.isEmergency, true);
  assert.equal(hinglishDanger.language, "hi-IN");

  const hindiDanger = detectRedFlags("अचानक सीने में दर्द हो रहा है");
  assert.equal(hindiDanger.isEmergency, true);
  assert.equal(hindiDanger.language, "hi-IN");

  const hinglishNegated = detectRedFlags("Seene me dard nahi hai, bas bukhar hai");
  assert.equal(hinglishNegated.isEmergency, false);

  const hindiNegated = detectRedFlags("सीने में दर्द नहीं है, सिर्फ बुखार है");
  assert.equal(hindiNegated.isEmergency, false);

  const hindiSecondClauseDanger = detectRedFlags("Bukhar nahi, lekin seene me dard hai");
  assert.equal(hindiSecondClauseDanger.isEmergency, true);
});

test("detectLanguage identifies English vs Hindi/Hinglish", () => {
  assert.equal(detectLanguage("I have fever since yesterday"), "en-IN");
  assert.equal(detectLanguage("Mujhe do din se bukhar aur khansi hai"), "hi-IN");
  assert.equal(detectLanguage("मुझे बुखार है"), "hi-IN");
});
