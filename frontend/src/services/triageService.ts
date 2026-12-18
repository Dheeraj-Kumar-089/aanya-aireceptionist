import type {
  ChatApiResponse,
  ChatRequestPayload,
  DashboardData,
  Doctor,
  EmergencyContacts,
  SlotRecord,
  VoiceLanguage,
} from "@/types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export function wsUrl(path: string): string {
  if (API_BASE) {
    return `${API_BASE.replace(/^http/i, "ws")}${path}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

export const DEFAULT_EMERGENCY_CONTACTS: EmergencyContacts = {
  emergencyHelpline: "08448025624",
  ambulanceDispatch: "09350538741",
  nationalEmergency: "112",
  nationalAmbulance: "108",
  receptionDesk: "011-22811700",
};

const RED_FLAG_PHRASES = [
  "chest pain",
  "chest pressure",
  "chest tightness",
  "can't breathe",
  "cannot breathe",
  "trouble breathing",
  "difficulty breathing",
  "shortness of breath",
  "unconscious",
  "passed out",
  "fainted",
  "severe bleeding",
  "heart attack",
  "seizure",
  "ambulance",
  "seene me dard",
  "seene mein dard",
  "saans nahi",
  "saans phool",
  "behosh",
  "सीने में दर्द",
  "सांस नहीं",
  "सांस लेने में तकलीफ",
  "बेहोश",
];

const CLAUSE_SPLIT = /[,.;!?।]|\b(?:but|however|lekin|par|magar)\b|लेकिन|पर|मगर/i;
const PRE_NEG =
  /(?:^|[\s,.;!?।])(no|not|without|never|none|don't|dont|nahi|nahin|bina|नहीं|बिना)(?=$|[\s,.;!?।])/i;
const POST_HI_NEG =
  /^\s*(?:toh\s+|bhi\s+)?(?:nahi|nahin|naa|mat|नहीं|नही)(?=$|[\s,.;!?।])/i;

export function hasLocalRedFlag(text: string): boolean {
  const lower = text.toLowerCase();
  for (const phrase of RED_FLAG_PHRASES) {
    const idx = lower.indexOf(phrase);
    if (idx === -1) continue;
    const before = lower.slice(Math.max(0, idx - 50), idx).split(CLAUSE_SPLIT).pop() || "";
    const after = lower.slice(idx + phrase.length, idx + phrase.length + 30).split(CLAUSE_SPLIT)[0] || "";
    if (!PRE_NEG.test(before) && !POST_HI_NEG.test(after)) {
      return true;
    }
  }
  return false;
}

export async function sendChatMessage(
  payload: ChatRequestPayload
): Promise<ChatApiResponse> {
  const res = await fetch(apiUrl("/api/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || data?.error || "Failed to contact Aanya.");
  }
  return data as ChatApiResponse;
}

export async function sendVoiceWav(
  wavBlob: Blob,
  opts: { sessionId?: string | null; language?: VoiceLanguage } = {}
): Promise<ChatApiResponse & { transcript?: string; sttUnavailable?: boolean }> {
  const params = new URLSearchParams();
  if (opts.sessionId) params.set("sessionId", opts.sessionId);
  if (opts.language) params.set("language", opts.language);

  const res = await fetch(apiUrl(`/api/voice?${params.toString()}`), {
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

export function notifyCallDisconnect(
  callId: string,
  reason = "Caller left mid-conversation"
): void {
  const url = apiUrl(`/api/calls/${encodeURIComponent(callId)}/disconnect`);
  const body = JSON.stringify({ reason });
  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    const blob = new Blob([body], { type: "application/json" });
    navigator.sendBeacon(url, blob);
    return;
  }
  void fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

export async function resolveCallbackAlert(callId: string): Promise<void> {
  const res = await fetch(
    apiUrl(`/api/calls/${encodeURIComponent(callId)}/callback-resolved`),
    { method: "POST" }
  );
  if (!res.ok) {
    throw new Error("Failed to mark callback completed.");
  }
}

export function subscribeClinicEvents(
  onMessage: (eventType: string, payload: unknown) => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  const es = new EventSource(apiUrl("/api/events"));

  es.onopen = () => onStatusChange?.(true);
  es.onerror = () => onStatusChange?.(false);

  const eventNames = [
    "snapshot",
    "call:updated",
    "call:disconnected",
    "call:callback_resolved",
    "call:logged",
    "escalation:created",
    "booking:created",
  ];

  for (const name of eventNames) {
    es.addEventListener(name, (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data);
        onMessage(name, parsed.payload ?? parsed);
      } catch {
        // ignore malformed SSE event
      }
    });
  }

  return () => {
    es.close();
  };
}

export async function fetchDashboard(): Promise<DashboardData> {
  const res = await fetch(apiUrl("/api/dashboard"));
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || "Failed to load dashboard.");
  }
  return data as DashboardData;
}

export async function fetchDoctors(): Promise<Doctor[]> {
  const res = await fetch(apiUrl("/api/doctors"));
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || "Failed to load doctors.");
  return (data.doctors ?? []) as Doctor[];
}

export async function fetchSlots(params?: {
  doctorId?: string;
  date?: string;
}): Promise<SlotRecord[]> {
  const search = new URLSearchParams();
  if (params?.doctorId) search.set("doctorId", params.doctorId);
  if (params?.date) search.set("date", params.date);
  const query = search.toString();
  const res = await fetch(apiUrl(`/api/slots${query ? `?${query}` : ""}`));
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || "Failed to load slots.");
  return (data.slots ?? []) as SlotRecord[];
}
