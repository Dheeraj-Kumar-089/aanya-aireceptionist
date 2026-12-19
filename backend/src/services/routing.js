const PULMONOLOGY_TERMS = [
  "wheezing",
  "wheeze",
  "chronic cough",
  "purani khansi",
  "breathlessness history",
  "copd",
  "asthma",
  "dama",
  "pulmonology",
  "pulmonologist",
  "neeraj",
  "दमा",
  "पुरानी खांसी",
  "सांस की बीमारी",
];

const GENERAL_MEDICINE_TERMS = [
  "fever",
  "bukhar",
  "cold",
  "zukam",
  "jukam",
  "sardi",
  "viral",
  "body ache",
  "badan dard",
  "sore throat",
  "gale me dard",
  "gale mein dard",
  "cough",
  "khansi",
  "flu",
  "bp",
  "blood pressure",
  "diabetes",
  "weakness",
  "kamzori",
  "general",
  "ambuj",
  "बुखार",
  "जुकाम",
  "सर्दी",
  "खांसी",
  "बदन दर्द",
  "गले में दर्द",
];

/**
 * Pure deterministic winter symptom router (never diagnoses).
 */
export function routeDepartment(symptoms = "") {
  const normalized = String(symptoms || "").trim().toLowerCase();
  if (!normalized) {
    return {
      department: "General Medicine",
      doctorId: "DOC-AMBUJ",
      doctorName: "Dr. Ambuj Garg",
      matchedKeywords: [],
    };
  }

  const pulmMatches = PULMONOLOGY_TERMS.filter((kw) => normalized.includes(kw));
  const genMatches = GENERAL_MEDICINE_TERMS.filter((kw) => normalized.includes(kw));

  if (pulmMatches.length > 0 && pulmMatches.length >= genMatches.length) {
    return {
      department: "Pulmonology",
      doctorId: "DOC-NEERAJ",
      doctorName: "Dr. Neeraj Jain",
      matchedKeywords: pulmMatches,
    };
  }

  return {
    department: "General Medicine",
    doctorId: "DOC-AMBUJ",
    doctorName: "Dr. Ambuj Garg",
    matchedKeywords: genMatches,
  };
}
