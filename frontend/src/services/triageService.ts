import type { ChatApiResponse } from "@/types";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export interface EmergencyContacts {
  emergencyHelpline: string;
  ambulanceDispatch: string;
  nationalEmergency: string;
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

export interface ClinicSlot {
  slotId: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  slotTime: string;
  displayTime: string;
  date: string;
  status: "AVAILABLE" | "BOOKED" | string;
  bookingId: string | null;
}

export interface Booking {
  bookingId: string;
  patientName: string;
  age: number | null;
  phone: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  slotTime: string;
  displayTime: string;
  date: string;
  symptoms: string;
  notes?: string;
  status: string;
  createdAt: string;
}

export interface CallLog {
  callId: string;
  callerName: string;
  callerAge: number | null;
  phone: string;
  symptoms: string;
  summary?: string;
  bookingId?: string | null;
  isEmergency: boolean;
  escalationStatus?: string;
  escalationReason?: string;
  emergencyNumbersGiven?: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface Advisory {
  advisoryId: string;
  title: string;
  category: string;
  severity: "info" | "warning" | "critical" | string;
  message: string;
  active: boolean;
}

export interface ChatResponse {
  sessionId: string;
  provider?: string;
  reply: string;
  escalated?: boolean;
  booking?: Booking | null;
  emergencyContacts?: EmergencyContacts;
  toolCalls?: Array<{ tool: string; input?: unknown; result?: unknown }>;
}

export interface DashboardData {
  success: boolean;
  storageMode: string;
  doctors: Doctor[];
  bookings: Booking[];
  escalations: CallLog[];
  callLogs: CallLog[];
  advisories: Advisory[];
}

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed (${response.status})`);
  }
  return data as T;
}

/** Send a caller message (spoken or typed) to Anaya. */
export async function sendChatMessage(params: {
  sessionId?: string | null;
  message: string;
}): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      sessionId: params.sessionId || undefined,
      message: params.message,
    }),
  });
}

/** Get the clinic's doctors. */
export async function fetchDoctors(): Promise<Doctor[]> {
  const data = await apiRequest<{ doctors: Doctor[] }>("/api/doctors");
  return data.doctors || [];
}

/** Get slots for a doctor and date (YYYY-MM-DD). */
export async function fetchSlots(params?: {
  doctorId?: string;
  date?: string;
}): Promise<ClinicSlot[]> {
  const query = new URLSearchParams();
  if (params?.doctorId) query.set("doctorId", params.doctorId);
  if (params?.date) query.set("date", params.date);
  const qs = query.toString();
  const data = await apiRequest<{ slots: ClinicSlot[] }>(
    `/api/slots${qs ? `?${qs}` : ""}`
  );
  return data.slots || [];
}

/** Manually book a clinic slot. */
export async function createBooking(payload: {
  patientName: string;
  doctorId: string;
  slotTime: string;
  age?: number;
  phone?: string;
  symptoms?: string;
  notes?: string;
}): Promise<{ success: boolean; booking?: Booking; error?: string }> {
  return apiRequest("/api/bookings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Load live Staff Dashboard data (bookings, escalations, doctors, winter advisories). */
export async function fetchDashboard(): Promise<DashboardData> {
  return apiRequest<DashboardData>("/api/dashboard");
}

export function wsUrl(path: string): string {
  if (API_BASE_URL) {
    return `${API_BASE_URL.replace(/^http/i, "ws")}${path}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

export async function sendVoiceWav(
  wavBlob: Blob,
  opts: { sessionId?: string | null; language?: string } = {}
): Promise<ChatApiResponse & { transcript?: string; sttUnavailable?: boolean }> {
  const params = new URLSearchParams();
  if (opts.sessionId) params.set("sessionId", opts.sessionId);
  if (opts.language) params.set("language", opts.language);

  const res = await fetch(`${API_BASE_URL}/api/voice?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "audio/wav" },
    body: wavBlob,
  });
  const data = await res.json();
  if (!res.ok && !data?.sttUnavailable) {
    throw new Error(data?.message || "Failed to process voice audio.");
  }
  return data;
}
