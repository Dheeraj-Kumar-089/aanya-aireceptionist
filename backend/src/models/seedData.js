const IST_OFFSET = "+05:30";

export const SEED_DOCTORS = [
  {
    doctorId: "DOC-AMBUJ",
    name: "Dr. Ambuj Garg",
    department: "General Medicine",
    specialty: "General Medicine",
    languages: ["en-IN", "hi-IN"],
    conditions: ["fever", "cough", "cold", "viral", "body ache", "sore throat", "hypertension", "weakness"],
    opdHours: "Mon-Sat, 10:30 AM - 5:30 PM",
    room: "OPD Room 2",
    demo: true,
  },
  {
    doctorId: "DOC-NEERAJ",
    name: "Dr. Neeraj Jain",
    department: "Pulmonology",
    specialty: "Pulmonology",
    languages: ["en-IN", "hi-IN"],
    conditions: ["asthma", "copd", "chronic cough", "wheezing", "breathlessness history", "respiratory"],
    opdHours: "Mon-Sat, 10:30 AM - 5:30 PM",
    room: "OPD Room 5",
    demo: true,
  },
  {
    doctorId: "DOC-PRIYA",
    name: "Dr. Priya Sharma",
    department: "General Medicine",
    specialty: "General Medicine",
    languages: ["en-IN", "hi-IN"],
    conditions: ["routine checkup", "seasonal flu", "blood pressure"],
    opdHours: "Mon-Sat, 11:00 AM - 5:00 PM",
    room: "OPD Room 3",
    demo: true,
  },
  {
    doctorId: "DOC-ROHIT",
    name: "Dr. Rohit Verma",
    department: "Geriatric Care",
    specialty: "Geriatric Care",
    languages: ["en-IN", "hi-IN"],
    conditions: ["joint stiffness", "senior wellness", "winter fatigue"],
    opdHours: "Mon-Sat, 10:30 AM - 4:30 PM",
    room: "OPD Room 1",
    demo: true,
  },
];

export const SEED_ADVISORIES = [
  {
    advisoryId: "ADV-01",
    title: "Layer Up for Cold Mornings",
    category: "Warm Clothing",
    severity: "info",
    text_en:
      "Seniors should wear thermal innerwear, woollen socks, and cover ears and chest before stepping out in cold morning air.",
    text_hi:
      "वरिष्ठ नागरिकों को सुबह की ठंड में बाहर निकलने से पहले गर्म इनरवेयर, ऊनी मोज़े पहनने और कान व सीना ढक कर रखने चाहिए।",
    message:
      "Seniors should wear thermal innerwear, woollen socks, and cover ears and chest before stepping out in cold morning air.",
    active: true,
    demo: true,
  },
  {
    advisoryId: "ADV-02",
    title: "Dense Fog Travel Advisory",
    category: "Fog Safety",
    severity: "warning",
    text_en:
      "Morning visibility is low due to winter fog. Avoid unnecessary early morning travel and keep regular medicines stocked for 7 days.",
    text_hi:
      "सर्दियों के कोहरे के कारण सुबह दृश्यता कम है। अनावश्यक सुबह की यात्रा से बचें और नियमित दवाइयाँ कम से कम 7 दिन के लिए घर पर रखें।",
    message:
      "Morning visibility is low due to winter fog. Avoid unnecessary early morning travel and keep regular medicines stocked for 7 days.",
    active: true,
    demo: true,
  },
  {
    advisoryId: "ADV-03",
    title: "Never Ignore Chest Pain or Breathlessness",
    category: "Emergency Alert",
    severity: "critical",
    text_en:
      "Cold weather can strain the heart and lungs. Call 112 immediately for chest pain, tightness, or sudden trouble breathing.",
    text_hi:
      "ठंड के मौसम में दिल और फेफड़ों पर दबाव बढ़ सकता है। सीने में दर्द, जकड़न या अचानक सांस लेने में तकलीफ होने पर तुरंत 112 पर कॉल करें।",
    message:
      "Cold weather can strain the heart and lungs. Call 112 immediately for chest pain, tightness, or sudden trouble breathing.",
    active: true,
    demo: true,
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
  for (let offset = 0; offset < 5; offset += 1) {
    const target = new Date(baseDate.getTime() + offset * 86400000);
    const dateStr = formatDateIST(target);
    if (getWeekdayIST(dateStr) === "Sun") continue;

    for (const doc of SEED_DOCTORS) {
      for (const t of DAILY_TIMES) {
        const startTime = `${dateStr}T${t.time}${IST_OFFSET}`;
        const isPreBooked =
          offset === 0 && doc.doctorId === "DOC-AMBUJ" && t.time === "10:30:00";
        slots.push({
          slotId: `${doc.doctorId}#${startTime}`,
          doctorId: doc.doctorId,
          doctorName: doc.name,
          department: doc.department,
          specialty: doc.specialty,
          startTime,
          slotTime: startTime,
          date: dateStr,
          displayTime: t.label,
          status: isPreBooked ? "BOOKED" : "AVAILABLE",
          bookingId: isPreBooked ? "AANYA-SEED-001" : null,
          demo: true,
        });
      }
    }
  }
  return slots;
}

export function buildSeedBookings(baseDate = new Date()) {
  const today = formatDateIST(baseDate);
  const startTime = `${today}T10:30:00${IST_OFFSET}`;
  return [
    {
      bookingId: "AANYA-SEED-001",
      slotId: `DOC-AMBUJ#${startTime}`,
      patientName: "Sunita Verma (Demo)",
      age: 71,
      phone: "9811001122",
      doctorId: "DOC-AMBUJ",
      doctorName: "Dr. Ambuj Garg",
      department: "General Medicine",
      specialty: "General Medicine",
      startTime,
      slotTime: startTime,
      displayTime: "10:30 AM",
      date: today,
      language: "en-IN",
      symptomsSummary: "Seasonal cold and mild joint stiffness",
      symptoms: "Seasonal cold and mild joint stiffness",
      doctorBrief: "Sunita Verma (Demo) (71y) · Seasonal cold and mild joint stiffness · Dr. Ambuj Garg (General Medicine) @ 10:30 AM",
      notes: "Demo data",
      status: "CONFIRMED",
      demo: true,
      createdAt: new Date(baseDate.getTime() - 3600000).toISOString(),
    },
  ];
}
