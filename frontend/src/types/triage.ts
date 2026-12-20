import type { BookingRecord, EmergencyContacts } from "./clinic";

export type ChatRole = "user" | "assistant";

export type VoiceLanguage = "auto" | "en-IN" | "hi-IN";

export interface TelemetryMetrics {
  sttMs?: number;
  llmMs?: number;
  ttsMs?: number;
  agentMs?: number;
  pollyMs?: number;
}

export interface SafetyCheckStatus {
  status: "clear" | "emergency";
  category?: string | null;
  matchedTriggers?: string[];
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  timestamp: string;
  escalated?: boolean;
  booking?: BookingRecord | null;
}

export interface ChatRequestPayload {
  sessionId?: string | null;
  message: string;
  language?: VoiceLanguage;
  includeAudio?: boolean;
}

export interface ChatToolCallSummary {
  tool: string;
  input?: Record<string, unknown>;
  result?: unknown;
}

export interface ChatApiResponse {
  sessionId: string;
  provider?: string;
  language?: string;
  reply: string;
  escalated?: boolean;
  emergencyContacts?: EmergencyContacts;
  booking?: BookingRecord | null;
  cancelledBooking?: BookingRecord | null;
  rescheduledBooking?: BookingRecord | null;
  toolCalls?: ChatToolCallSummary[];
  safetyCheck?: SafetyCheckStatus;
  telemetry?: TelemetryMetrics;
  audioBase64?: string | null;
  audioUrl?: string | null;
  audioContentType?: string;
  ttsProvider?: string;
}
