/**
 * AI Triage & Smart Clinic Flow — Pluggable ML Model Layer
 *
 * All triage logic lives in this single isolated service file. Teammates can
 * replace the rule-based mock engine below with a real AI/ML model API endpoint
 * without touching any UI or Supabase components.
 *
 * TODO: Replace the mock engine in `runTriage()` with an external AI/ML model
 * API endpoint. The function signature and TypeScript interfaces below are the
 * contract — keep them stable so UI and Supabase code never needs to change.
 */

export type Severity = "urgent" | "routine";

export interface TriageInput {
  /** Free-text symptoms entered or spoken by the client. */
  symptoms: string;
  /** Optional client user id (nullable for guests). */
  client_user_id?: string | null;
}

export interface TriageResponse {
  /** The next focused follow-up question to ask the client (one at a time). */
  nextQuestion: string | null;
  /** Whether the symptoms indicate urgent / severe signs. */
  isUrgent: boolean;
  /** Computed severity level. */
  severity: Severity;
  /** Recommended action for the client. */
  recommendedAction: string;
  /** Emergency numbers to show when urgent. */
  emergencyNumbers: string[];
  /** Whether triage is complete (no more questions needed). */
  isComplete: boolean;
}

export interface TriageSession {
  id: string;
  symptoms: string;
  answers: Record<string, string>;
  step: "symptoms" | "questioning" | "decision";
  currentQuestionIndex: number;
  response: TriageResponse | null;
}

/**
 * Red-flag keywords that immediately trigger an Urgent severity decision.
 * Never attempts to diagnose — only routes to emergency care.
 */
const RED_FLAG_KEYWORDS = [
  "chest pain",
  "can't breathe",
  "cannot breathe",
  "trouble breathing",
  "difficulty breathing",
  "shortness of breath",
  "unconscious",
  "unresponsive",
  "severe bleeding",
  "severe worsening",
  "getting worse quickly",
  "stroke",
  "heart attack",
  "seizure",
  "choking",
  "suicidal",
  "overdose",
];

/**
 * Routine symptom keywords that suggest a non-urgent visit.
 */
const ROUTINE_KEYWORDS = [
  "fever",
  "cough",
  "cold",
  "headache",
  "sore throat",
  "rash",
  "sprain",
  "minor cut",
  "allergy",
  "fatigue",
  "nausea",
];

/**
 * Follow-up questions asked one at a time to assess severity.
 * Each question targets a specific red-flag indicator.
 */
export const FOLLOW_UP_QUESTIONS = [
  "Are you experiencing chest pain, pressure, or tightness?",
  "Are you having trouble breathing or shortness of breath?",
  "Are you feeling faint, dizzy, or losing consciousness?",
  "Do you have severe or uncontrolled bleeding?",
  "Are you experiencing sudden weakness, numbness, or trouble speaking?",
];

/**
 * Normalize text for keyword matching.
 */
function normalize(text: string): string {
  return text.toLowerCase().trim();
}

/**
 * Check if any red-flag keyword is present in the text.
 */
function hasRedFlag(text: string): boolean {
  const lower = normalize(text);
  return RED_FLAG_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Check if any routine keyword is present in the text.
 */
function hasRoutine(text: string): boolean {
  const lower = normalize(text);
  return ROUTINE_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Rule-based mock triage engine.
 *
 * Detects red-flag keywords (chest pain, can't breathe, unconscious, etc.) as
 * Urgent, and routine symptoms (fever, cough, cold, etc.) as Routine.
 * Asks one focused follow-up question at a time until a decision is reached.
 *
 * TODO: Replace with external AI/ML model API endpoint.
 */
export function runTriage(input: TriageInput): TriageResponse {
  // TODO: Replace with external AI/ML model API endpoint
  const { symptoms } = input;
  const lower = normalize(symptoms);

  // Step 1: Immediate red-flag detection → Urgent, halt booking
  if (hasRedFlag(lower)) {
    return {
      nextQuestion: null,
      isUrgent: true,
      severity: "urgent",
      recommendedAction:
        "Seek emergency care immediately. Do not book a routine appointment.",
      emergencyNumbers: ["112", "108"],
      isComplete: true,
    };
  }

  // Step 2: Routine symptoms → ask follow-up questions one at a time
  if (hasRoutine(lower) || symptoms.length > 0) {
    return {
      nextQuestion: FOLLOW_UP_QUESTIONS[0],
      isUrgent: false,
      severity: "routine",
      recommendedAction:
        "Answer the follow-up question so we can assess the right care path.",
      emergencyNumbers: [],
      isComplete: false,
    };
  }

  // No symptoms entered yet
  return {
    nextQuestion: null,
    isUrgent: false,
    severity: "routine",
    recommendedAction: "Please share your symptoms to begin triage.",
    emergencyNumbers: [],
    isComplete: false,
  };
}

/**
 * Evaluate a follow-up answer against red-flag keywords.
 * Returns the next question if more assessment is needed, or a final decision.
 *
 * @param answer - The client's answer to the current follow-up question
 * @param questionIndex - Index of the question that was just answered (0-based)
 */
export function evaluateFollowUp(answer: string, questionIndex: number): TriageResponse {
  const lower = normalize(answer);

  if (hasRedFlag(lower)) {
    return {
      nextQuestion: null,
      isUrgent: true,
      severity: "urgent",
      recommendedAction:
        "Seek emergency care immediately. Do not book a routine appointment.",
      emergencyNumbers: ["112", "108"],
      isComplete: true,
    };
  }

  // No red flags in this answer
  const nextIndex = questionIndex + 1;
  if (nextIndex < FOLLOW_UP_QUESTIONS.length) {
    // Ask the next follow-up question
    return {
      nextQuestion: FOLLOW_UP_QUESTIONS[nextIndex],
      isUrgent: false,
      severity: "routine",
      recommendedAction:
        "Answer the follow-up question so we can assess the right care path.",
      emergencyNumbers: [],
      isComplete: false,
    };
  }

  // All follow-up questions answered without red flags → Routine decision
  return {
    nextQuestion: null,
    isUrgent: false,
    severity: "routine",
    recommendedAction:
      "No urgent signs detected. You may proceed to book a routine clinic slot.",
    emergencyNumbers: [],
    isComplete: true,
  };
}

/**
 * Get the nearest low-wait clinic for emergency routing.
 * Returns a mock fallback list if none are seeded yet.
 */
export function getEmergencyClinic(): {
  name: string;
  address: string;
  phone: string;
  wait_status: "low" | "moderate" | "high";
  is_emergency_capable: boolean;
} | null {
  // Mock fallback — replaced by real DB lookup in the UI layer.
  return {
    name: "LivelyLife Central Clinic",
    address: "12 Wellness Street, Springfield",
    phone: "555-0100",
    wait_status: "low",
    is_emergency_capable: true,
  };
}
