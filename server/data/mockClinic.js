const doctors = [
  {
    doctorId: "doc_ambuj",
    name: "Dr. Ambuj Garg",
    department: "General Medicine",
    keywords: [
      "fever",
      "cold",
      "flu",
      "infection",
      "bp",
      "blood pressure",
      "diabetes",
      "weakness",
      "routine",
      "general",
      "physician",
      "ambuj",
      "garg",
    ],
    opdHours: "Mon-Sat, 10:30 AM - 6:00 PM IST",
  },
  {
    doctorId: "doc_neeraj",
    name: "Dr. Neeraj Jain",
    department: "Pulmonology",
    keywords: [
      "cough",
      "chronic cough",
      "asthma",
      "lung",
      "lungs",
      "wheezing",
      "congestion",
      "breathing",
      "pulmonology",
      "pulmonologist",
      "neeraj",
      "jain",
    ],
    opdHours: "Mon-Sat, 10:30 AM - 6:00 PM IST",
  },
];

// Daily 30-minute consultation windows inside Mon-Sat 10:30 AM - 6:00 PM IST
const DAILY_SLOT_TEMPLATES = [
  { time: "10:30", displayTime: "10:30 AM" },
  { time: "11:30", displayTime: "11:30 AM" },
  { time: "12:30", displayTime: "12:30 PM" },
  { time: "14:30", displayTime: "2:30 PM" },
  { time: "15:30", displayTime: "3:30 PM" },
  { time: "16:30", displayTime: "4:30 PM" },
  { time: "17:30", displayTime: "5:30 PM" },
];

function getTodayIST() {
  // en-CA formats reliably as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function generateMockSlots(daysAhead = 7) {
  const [year, month, day] = getTodayIST().split("-").map(Number);
  const startUtc = Date.UTC(year, month - 1, day);
  const generated = [];

  for (let offset = 0; offset < daysAhead; offset++) {
    const current = new Date(startUtc);
    current.setUTCDate(current.getUTCDate() + offset);

    // OPD is closed on Sunday (0 = Sunday in UTC)
    if (current.getUTCDay() === 0) continue;

    const dateStr = current.toISOString().slice(0, 10);

    for (const doctor of doctors) {
      for (const tpl of DAILY_SLOT_TEMPLATES) {
        // Mark a couple of early slots booked so availability filtering is testable
        const isPreBooked =
          offset === 0 &&
          ((doctor.doctorId === "doc_ambuj" && tpl.time === "10:30") ||
            (doctor.doctorId === "doc_neeraj" && tpl.time === "11:30"));

        generated.push({
          slotId: `${doctor.doctorId}#${dateStr}#${tpl.time}`,
          doctorId: doctor.doctorId,
          doctorName: doctor.name,
          department: doctor.department,
          date: dateStr,
          time: tpl.time,
          displayTime: tpl.displayTime,
          status: isPreBooked ? "booked" : "available",
        });
      }
    }
  }

  return generated;
}

const slots = generateMockSlots(7);

module.exports = {
  doctors,
  slots,
  getTodayIST,
};