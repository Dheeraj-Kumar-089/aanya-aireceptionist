export const EMERGENCY_CONTACTS = {
  emergencyHelpline: "08448025624",
  ambulanceDispatch: "09350538741",
  nationalEmergency: "112",
  receptionDesk: "011-22811700",
};

const RED_FLAG_PATTERNS = [
  { label: "chest pain", regex: /\b(chest pain|chest tightness|heart attack|crushing chest|pain in (my )?chest)\b/i },
  { label: "difficulty breathing", regex: /\b(can'?t breathe|cannot breathe|trouble breathing|difficulty breathing|shortness of breath|breathless|gasping)\b/i },
  { label: "unconsciousness", regex: /\b(unconscious|passed out|fainted|not waking up|unresponsive)\b/i },
  { label: "seizure", regex: /\b(seizure|convulsion|fits)\b/i },
  { label: "severe bleeding", regex: /\b(severe bleeding|heavy bleeding|blood loss)\b/i },
];

/**
 * Deterministic safety check so medical red flags always trigger emergency escalation
 * regardless of LLM output.
 */
export function detectRedFlags(text) {
  const input = String(text || "");
  const matched = RED_FLAG_PATTERNS.filter((p) => p.regex.test(input)).map(
    (p) => p.label
  );
  return {
    isEmergency: matched.length > 0,
    matchedTriggers: matched,
  };
}
