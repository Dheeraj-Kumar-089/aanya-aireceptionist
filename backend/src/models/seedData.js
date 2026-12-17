const IST_OFFSET = "+05:30";

export const SEED_DOCTORS = [
  {
    doctorId: "DOC-AMBUJ",
    name: "Dr. Ambuj Garg",
    specialty: "General Medicine",
    conditions: ["fever", "cough", "cold", "viral", "hypertension", "weakness"],
    opdHours: "Mon-Sat, 10:30 AM - 5:30 PM",
    room: "OPD Room 2",
  },
  {
    doctorId: "DOC-NEERAJ",
    name: "Dr. Neeraj Jain",
    specialty: "Pulmonology",
    conditions: ["asthma", "copd", "chronic cough", "wheezing", "respiratory"],
    opdHours: "Mon-Sat, 10:30 AM - 5:30 PM",
    room: "OPD Room 5",
  },
];

export const SEED_ADVISORIES = [
  {
    advisoryId: "ADV-01",
    title: "Layer Up for Cold Mornings",
    category: "Warm Clothing",
    severity: "info",
    message:
      "Seniors should wear thermal innerwear, woollen socks, and cover ears/chest before stepping out before 9 AM.",
    active: true,
  },
  {
    advisoryId: "ADV-02",
    title: "Dense Fog Travel Advisory",
    category: "Fog Safety",
    severity: "warning",
    message:
      "Delhi morning visibility is low due to winter fog. Avoid unnecessary early morning travel and carry a flashlight or reflective strip.",
    active: true,
  },
  {
    advisoryId: "ADV-03",
    title: "Winter Medicine Stock Check",
    category: "Medicine Stock",
    severity: "info",
    message:
      "Keep at least 7 days of regular blood pressure, diabetes, inhaler, and fever medications stocked at home.",
    active: true,
  },
  {
    advisoryId: "ADV-04",
    title: "Never Ignore Chest Pain or Breathlessness",
    category: "Emergency Alert",
    severity: "critical",
    message:
      "Cold weather narrows blood vessels. Seek emergency care immediately for chest pain, tightness, or sudden difficulty breathing.",
    active: true,
  },
];

function formatDateIST(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function getWeekdayIST(dateStr) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(new Date(`${dateStr}T12:00:00Z`));
}

const DAILY_TIMES = [
  { time: "10:30:00", label: "10:30 AM" },
  { time: "11:30:00", label: "11:30 AM" },
  { time: "14:30:00", label: "2:30 PM" },
  { time: "16:00:00", label: "4:00 PM" },
  { time: "17:00:00", label: "5:00 PM" },
];

export function buildSeedSlots(baseDate = new Date()) {
  const slots = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const target = new Date(baseDate.getTime() + offset * 86400000);
    const dateStr = formatDateIST(target);
    if (getWeekdayIST(dateStr) === "Sun") continue;

    for (const doc of SEED_DOCTORS) {
      for (const t of DAILY_TIMES) {
        const slotTime = `${dateStr}T${t.time}${IST_OFFSET}`;
        const isPreBooked =
          offset === 0 && doc.doctorId === "DOC-AMBUJ" && t.time === "10:30:00";
        slots.push({
          doctorId: doc.doctorId,
          slotTime,
          slotId: `${doc.doctorId}#${slotTime}`,
          date: dateStr,
          displayTime: t.label,
          doctorName: doc.name,
          specialty: doc.specialty,
          status: isPreBooked ? "BOOKED" : "AVAILABLE",
          bookingId: isPreBooked ? "AANYA-SEED-001" : null,
        });
      }
    }
  }
  return slots;
}

export function buildSeedBookings(baseDate = new Date()) {
  const today = formatDateIST(baseDate);
  return [
    {
      bookingId: "AANYA-SEED-001",
      patientName: "Sunita Verma",
      age: 71,
      phone: "9811001122",
      doctorId: "DOC-AMBUJ",
      doctorName: "Dr. Ambuj Garg",
      specialty: "General Medicine",
      slotTime: `${today}T10:30:00${IST_OFFSET}`,
      displayTime: "10:30 AM",
      date: today,
      symptoms: "Seasonal cold and mild joint stiffness",
      notes: "Morning slot before fog gets heavy",
      status: "CONFIRMED",
      createdAt: new Date(baseDate.getTime() - 3600000).toISOString(),
    },
  ];
}
