export interface EmergencyContacts {
  emergencyHelpline: string;
  ambulanceDispatch: string;
  nationalEmergency: string;
  nationalAmbulance?: string;
  receptionDesk: string;
}

export interface Doctor {
  doctorId: string;
  name: string;
  specialty: string;
  conditions: string[];
  opdHours: string;
  room: string;
}

export interface SlotRecord {
  doctorId: string;
  slotTime: string;
  slotId: string;
  date: string;
  displayTime: string;
  doctorName: string;
  specialty: string;
  status: "AVAILABLE" | "BOOKED";
  bookingId: string | null;
}

export interface BookingRecord {
  bookingId: string;
  patientName: string;
  age: number | null;
  phone: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  slotTime: string;
  date: string;
  displayTime: string;
  symptoms: string;
  doctorBrief?: string;
  notes?: string;
  status: "CONFIRMED" | "CANCELLED";
  createdAt: string;
}

export interface CallLogRecord {
  callId: string;
  callerName: string;
  callerAge: number | null;
  phone: string;
  symptoms: string;
  summary?: string;
  doctorBrief?: string;
  language?: string;
  isEmergency: boolean;
  escalationStatus?: string;
  escalationReason?: string;
  emergencyNumbersGiven?: string[];
  callbackNeeded?: boolean;
  disconnectStatus?: string;
  disconnectReason?: string;
  bookingId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ActiveCallRecord {
  callId: string;
  callerName: string;
  language: string;
  status: string;
  stage: string;
  lastUtterance: string;
  turnCount: number;
  startedAt: string;
  updatedAt: string;
}

export interface WinterAdvisory {
  advisoryId: string;
  title: string;
  category: string;
  severity: "info" | "warning" | "critical";
  message: string;
  active: boolean;
}

export interface DashboardData {
  storageMode: string;
  doctors: Doctor[];
  bookings: BookingRecord[];
  escalations: CallLogRecord[];
  callbackAlerts?: CallLogRecord[];
  activeCalls?: ActiveCallRecord[];
  callLogs: CallLogRecord[];
  advisories: WinterAdvisory[];
}
