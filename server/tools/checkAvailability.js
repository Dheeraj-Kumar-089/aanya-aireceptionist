// server/tools/checkAvailability.js
const { doctors, slots, getTodayIST } = require("../data/mockClinic");

// 1. Bedrock Converse API schema (placed inside toolConfig.tools)
const checkAvailabilityToolSpec = {
  toolSpec: {
    name: "check_availability",
    description:
      "Check available consultation slots for Anaya Winter Care Clinic doctors on a given date. Use this whenever a caller asks to see a doctor, check timings, or book a non-emergency appointment.",
    inputSchema: {
      json: {
        type: "object",
        properties: {
          department: {
            type: "string",
            enum: ["General Medicine", "Pulmonology"],
            description:
              "Clinic department: 'General Medicine' (fever, cold, infections, BP, diabetes, routine care) or 'Pulmonology' (cough, asthma, breathing concerns).",
          },
          doctorName: {
            type: "string",
            description:
              "Optional doctor name if requested, e.g. 'Dr. Ambuj Garg' or 'Dr. Neeraj Jain'.",
          },
          symptom: {
            type: "string",
            description:
              "Optional brief non-emergency symptom phrase (e.g. 'fever', 'cough') to match a suitable doctor when department and doctorName are omitted.",
          },
          date: {
            type: "string",
            description:
              "Preferred appointment date in YYYY-MM-DD format, or 'today' / 'tomorrow'. Defaults to today (IST) if omitted.",
          },
        },
        required: [],
      },
    },
  },
};

function addDaysToIsoDate(isoDate, daysToAdd) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + daysToAdd);
  return dt.toISOString().slice(0, 10);
}

function resolveDate(dateInput) {
  const today = getTodayIST();
  if (!dateInput) return { date: today, valid: true };

  const cleaned = String(dateInput).trim().toLowerCase();
  if (cleaned === "today") return { date: today, valid: true };
  if (cleaned === "tomorrow") return { date: addDaysToIsoDate(today, 1), valid: true };

  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const [y, m, d] = cleaned.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const isRealDate =
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d;
    if (isRealDate) return { date: cleaned, valid: true };
  }

  return { date: cleaned, valid: false };
}

function isSunday(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

function matchDoctors({ doctorName, department, symptom }) {
  const nameQ = String(doctorName || "").trim().toLowerCase();
  if (nameQ) {
    const byName = doctors.filter(
      (doc) =>
        doc.name.toLowerCase().includes(nameQ) ||
        doc.doctorId.toLowerCase().includes(nameQ)
    );
    if (byName.length > 0) return byName;
  }

  const deptQ = String(department || "").trim().toLowerCase();
  if (deptQ) {
    const byDept = doctors.filter((doc) =>
      doc.department.toLowerCase().includes(deptQ)
    );
    if (byDept.length > 0) return byDept;
  }

  const symptomQ = String(symptom || "").trim().toLowerCase();
  if (symptomQ) {
    const scored = doctors
      .map((doc) => ({
        doc,
        score: doc.keywords.filter((kw) => symptomQ.includes(kw)).length,
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    if (scored.length > 0) {
      // If both doctors tie (e.g., "fever and cough"), return both options.
      const topScore = scored[0].score;
      return scored.filter((item) => item.score === topScore).map((item) => item.doc);
    }
  }

  return doctors;
}

// 2. Pure tool handler (swap the array filter for DynamoDB on Day 2)
async function checkAvailability(input = {}) {
  const { doctorName, department, symptom, date: rawDate } = input;
  const resolved = resolveDate(rawDate);

  if (!resolved.valid) {
    return {
      ok: false,
      error: `Invalid date '${rawDate}'. Use YYYY-MM-DD, 'today', or 'tomorrow'.`,
      availableSlots: [],
    };
  }

  const date = resolved.date;

  if (isSunday(date)) {
    return {
      ok: true,
      date,
      clinicClosed: true,
      message:
        "OPD is closed on Sundays. Clinic hours are Monday to Saturday, 10:30 AM to 6:00 PM IST.",
      nextOpenDate: addDaysToIsoDate(date, 1),
      availableSlots: [],
    };
  }

  const matchedDoctors = matchDoctors({ doctorName, department, symptom });

  // Cap at 2 open slots per matched doctor so spoken replies stay brief
  const availableSlots = [];
  for (const doc of matchedDoctors) {
    const docSlots = slots
      .filter(
        (s) =>
          s.doctorId === doc.doctorId &&
          s.date === date &&
          s.status === "available"
      )
      .slice(0, 2)
      .map((s) => ({
        slotId: s.slotId,
        doctorId: s.doctorId,
        doctorName: s.doctorName,
        department: s.department,
        date: s.date,
        time: s.time,
        displayTime: s.displayTime,
      }));
    availableSlots.push(...docSlots);
  }

  if (availableSlots.length === 0) {
    return {
      ok: true,
      date,
      matchedDoctors: matchedDoctors.map((d) => d.name),
      message: `No open slots found for ${date}. Please try another date within the next 6 clinic days.`,
      availableSlots: [],
    };
  }

  return {
    ok: true,
    date,
    matchedDoctors: matchedDoctors.map((d) => ({
      doctorId: d.doctorId,
      name: d.name,
      department: d.department,
    })),
    availableSlots,
  };
}

module.exports = {
  checkAvailability,
  checkAvailabilityToolSpec,
};