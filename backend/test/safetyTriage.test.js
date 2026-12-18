import test from "node:test";
import assert from "node:assert/strict";
import { EMERGENCY_CONTACTS, detectLanguage, detectRedFlags } from "../src/services/safetyTriage.js";

test("detectRedFlags triggers on English medical emergencies", () => {
  const res = detectRedFlags("I am having severe chest pain and trouble breathing");
  assert.equal(res.isEmergency, true);
  assert.equal(res.category, "medical_emergency");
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
