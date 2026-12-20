import type {
  ActiveCallRecord,
  BookingRecord,
  CallLogRecord,
  DashboardData as ClinicDashboardData,
  Doctor,
  EmergencyContacts,
  SlotRecord,
  WinterAdvisory,
} from "@/types/clinic";
import type { ChatApiResponse, VoiceLanguage } from "@/types/triage";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(
  /\/+$/,
  ""
);

export type {
  ActiveCallRecord,
  Doctor,
  EmergencyContacts,
};
export type ClinicSlot = SlotRecord;
export type Booking = BookingRecord;
export type CallLog = CallLogRecord;
export type Advisory = WinterAdvisory;
export type ChatResponse = ChatApiResponse;
export type DashboardData = ClinicDashboardData;

export interface PrebuiltClipResponse {
  success: boolean;
  clipKey: string;
  audioBase64?: string | null;
  audioUrl?: string | null;
  contentType?: string;
  provider?: string;
  [key: string]: unknown;
}

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Request failed (${response.status})`
    );
  }
  return data as T;
}

/** Check backend health status. */
export async function checkHealth(): Promise<{
  ok?: boolean;
  status?: string;
  [key: string]: unknown;
}> {
  return apiRequest("/health");
}

/** Send a caller message (spoken or typed) to Aanya. */
export async function sendChatMessage(params: {
  sessionId?: string | null;
  message: string;
  language?: VoiceLanguage;
  includeAudio?: boolean;
}): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      sessionId: params.sessionId || undefined,
      message: params.message,
      language: params.language,
      includeAudio: params.includeAudio,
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

/** Cancel a confirmed booking and release its slot. */
export async function cancelBooking(
  bookingId: string,
  reason = "Cancelled from Staff Dashboard"
): Promise<{ success: boolean; booking?: Booking; releasedSlotId?: string; error?: string }> {
  return apiRequest(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Reschedule a confirmed booking to a new open slot. */
export async function rescheduleBooking(
  bookingId: string,
  payload: {
    newSlotId?: string;
    doctorId?: string;
    doctorName?: string;
    slotTime?: string;
    displayTime?: string;
    date?: string;
    reason?: string;
  }
): Promise<{
  success: boolean;
  booking?: Booking;
  oldSlotId?: string;
  newSlotId?: string;
  alternatives?: ClinicSlot[];
  error?: string;
}> {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(bookingId)}/reschedule`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/** Load live Staff Dashboard data (bookings, escalations, call logs, active calls, advisories). */
export async function fetchDashboard(): Promise<DashboardData> {
  return apiRequest<DashboardData>("/api/dashboard");
}

/** Acknowledge an emergency alert from the Staff Dashboard. */
export async function acknowledgeAlert(
  alertId: string
): Promise<{ success: boolean; [key: string]: unknown }> {
  return apiRequest(`/api/alerts/${encodeURIComponent(alertId)}/ack`, {
    method: "POST",
  });
}

/** Mark a dropped-call callback alert as resolved. */
export async function resolveCallback(
  callId: string
): Promise<{ success: boolean; [key: string]: unknown }> {
  return apiRequest(
    `/api/calls/${encodeURIComponent(callId)}/callback-resolved`,
    {
      method: "POST",
    }
  );
}

/** Cleanly end an active call session (used on New Call / unload). */
export async function endCallSession(callId: string): Promise<void> {
  if (!callId) return;
  try {
    await fetch(`${API_BASE_URL}/api/calls/${encodeURIComponent(callId)}/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    });
  } catch {
    // Non-fatal cleanup
  }
}

/** Fetch a prebuilt audio clip (e.g. emergency 112 or filler MP3). */
export async function fetchPrebuiltClip(
  clipKey: string
): Promise<PrebuiltClipResponse> {
  return apiRequest<PrebuiltClipResponse>(
    `/api/tts/clip/${encodeURIComponent(clipKey)}`
  );
}

/** Build the Server-Sent Events URL for live dashboard updates. */
export function eventsUrl(path = "/api/events"): string {
  return `${API_BASE_URL}${path}`;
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
