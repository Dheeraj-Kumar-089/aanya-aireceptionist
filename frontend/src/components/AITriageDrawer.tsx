"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  X,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  AlertCircle,
  CheckCircle,
  CheckCircle2,
  Phone,
  Loader2,
  RotateCcw,
  MessageCircle,
  CalendarClock,
  Radio,
  ShieldAlert,
} from "lucide-react";
import {
  endCallSession,
  fetchPrebuiltClip,
  sendChatMessage,
  type Booking,
  type ClinicSlot,
  type EmergencyContacts,
} from "@/services/triageService";
import {
  useAanyaVoice,
  type VoicePipelineMode,
} from "@/hooks/useAanyaVoice";
import type {
  ChatApiResponse,
  ChatToolCallSummary,
  SafetyCheckStatus,
  TelemetryMetrics,
  VoiceLanguage,
} from "@/types/triage";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  booking?: Booking | null;
  escalated?: boolean;
  emergencyContacts?: EmergencyContacts;
  offeredSlots?: ClinicSlot[];
}

const DEFAULT_EMERGENCY_CONTACTS: EmergencyContacts = {
  emergencyHelpline: "08448025624",
  ambulanceDispatch: "09350538741",
  nationalEmergency: "112",
  receptionDesk: "011-22811700",
};

function getInitialGreeting(language: VoiceLanguage): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    text:
      language === "hi-IN"
        ? "नमस्ते, मैं आन्‍या बोल रही हूँ, Aanya Winter Care Clinic दिल्ली से। आज आपको क्या परेशानी हो रही है और मैं आपकी क्या मदद कर सकती हूँ?"
        : "Hello, this is Aanya at Aanya Winter Care Clinic, Delhi. How are you feeling today, and how can I help you?",
  };
}

const DEMO_BUTTONS: Array<{
  id: string;
  label: string;
  sublabel: string;
  language: VoiceLanguage;
  prompt: string;
  variant: "en" | "hi" | "emergency";
}> = [
  {
    id: "demo-en",
    label: "English Booking",
    sublabel: "Fever & cough • Book slot",
    language: "en-IN",
    prompt: "I have fever and cough for two days and want to book a doctor slot today.",
    variant: "en",
  },
  {
    id: "demo-hi",
    label: "हिन्दी बुकिंग (Hindi)",
    sublabel: "बुखार और खांसी • स्लॉट बुक करें",
    language: "hi-IN",
    prompt: "मुझे दो दिन से बुखार और खांसी है, आज डॉक्टर का समय बुक करना है।",
    variant: "hi",
  },
  {
    id: "demo-emergency",
    label: "Chest Pain Emergency",
    sublabel: "Red-flag interrupt • Call 112",
    language: "en-IN",
    prompt: "I have severe chest pain and trouble breathing",
    variant: "emergency",
  },
];

function extractOfferedSlots(
  reply: string,
  toolCalls?: ChatToolCallSummary[]
): ClinicSlot[] {
  const checkCall = toolCalls?.find(
    (t) => t.tool === "check_availability" || t.tool === "findSlots"
  );
  const result = checkCall?.result as
    | { availableSlots?: ClinicSlot[]; slots?: ClinicSlot[] }
    | undefined;
  const available = result?.availableSlots || result?.slots || [];
  if (available.length === 0) return [];

  const lowerReply = reply.toLowerCase();
  const mentioned = available.filter((slot) =>
    lowerReply.includes((slot.displayTime || "").toLowerCase())
  );
  return (mentioned.length > 0 ? mentioned : available).slice(0, 3);
}

function getPipelineLabel(mode: VoicePipelineMode): string {
  switch (mode) {
    case "aws-ws":
      return "WS Live";
    case "wav-http":
      return "WAV Fallback";
    case "browser-speech":
      return "Browser Speech";
  }
}

function formatMs(value?: number): string {
  return typeof value === "number" && Number.isFinite(value)
    ? `${Math.round(value)} ms`
    : "— ms";
}

export function AnayaReceptionistPanel({
  onClose,
  compact = false,
}: {
  onClose?: () => void;
  compact?: boolean;
}) {
  const [language, setLanguage] = useState<VoiceLanguage>("auto");
  const [messages, setMessages] = useState<ChatMessage[]>([
    getInitialGreeting("auto"),
  ]);
  const [inputText, setInputText] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestBooking, setLatestBooking] = useState<Booking | null>(null);
  const [emergencyInfo, setEmergencyInfo] = useState<EmergencyContacts | null>(
    null
  );
  const [telemetry, setTelemetry] = useState<TelemetryMetrics | null>(null);
  const [safetyCheck, setSafetyCheck] = useState<SafetyCheckStatus>({
    status: "clear",
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isLocked = Boolean(emergencyInfo);

  const applyTurnResponse = useCallback(
    (
      res: ChatApiResponse & { transcript?: string; isInterrupt?: boolean },
      options?: { appendTranscriptAsUser?: boolean }
    ) => {
      if (res.sessionId) {
        setSessionId(res.sessionId);
      }

      if (res.telemetry) {
        setTelemetry(res.telemetry);
      }

      const escalated = Boolean(res.escalated || res.isInterrupt);
      if (res.safetyCheck) {
        setSafetyCheck(
          escalated
            ? { ...res.safetyCheck, status: "emergency" }
            : res.safetyCheck
        );
      } else if (escalated) {
        setSafetyCheck({ status: "emergency" });
      } else {
        setSafetyCheck({ status: "clear" });
      }

      if (res.booking) {
        setLatestBooking(res.booking);
      }

      if (escalated) {
        setEmergencyInfo(res.emergencyContacts || DEFAULT_EMERGENCY_CONTACTS);
      }

      const offeredSlots =
        res.booking || escalated
          ? []
          : extractOfferedSlots(res.reply, res.toolCalls);

      const newMessages: ChatMessage[] = [];
      if (options?.appendTranscriptAsUser && res.transcript?.trim()) {
        newMessages.push({
          id: `u-voice-${Date.now()}`,
          role: "user",
          text: res.transcript.trim(),
        });
      }
      if (res.reply) {
        newMessages.push({
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          booking: res.booking,
          escalated,
          emergencyContacts: res.emergencyContacts,
          offeredSlots,
        });
      }
      if (newMessages.length > 0) {
        setMessages((prev) => [...prev, ...newMessages]);
      }

      return escalated;
    },
    []
  );

  const handleVoiceTurnResult = useCallback(
    (data: ChatApiResponse & { transcript?: string; isInterrupt?: boolean }) => {
      setError(null);
      setIsSending(false);
      // Audio playback for WS/WAV responses is already started inside useAanyaVoice
      applyTurnResponse(data, { appendTranscriptAsUser: true });
    },
    [applyTurnResponse]
  );

  const handleVoiceError = useCallback((message: string) => {
    setError(message);
    setIsSending(false);
  }, []);

  const handleTranscriptFallbackRef = useRef<(transcript: string) => void>(
    () => {}
  );
  const handleTranscriptFallback = useCallback((transcript: string) => {
    handleTranscriptFallbackRef.current(transcript);
  }, []);

  const {
    isListening,
    isSpeaking,
    isUserSpeaking,
    isProcessing,
    partialTranscript,
    voiceMode,
    startListening,
    stopListening,
    stopSpeaking,
    playReplyAudio,
  } = useAanyaVoice({
    sessionId,
    language,
    voiceOutputEnabled: !isMuted,
    onVoiceTurnResult: handleVoiceTurnResult,
    onTranscriptFallback: handleTranscriptFallback,
    onError: handleVoiceError,
    enableVad: true,
    autoRestartOnBargeIn: !isLocked && !isMuted,
    silenceMs: 1000,
  });

  const isBusy = isSending || isProcessing;

  const handleSend = useCallback(
    async (textToSend?: string, overrideLanguage?: VoiceLanguage) => {
      const clean = (textToSend ?? inputText).trim();
      if (!clean || isBusy || emergencyInfo) return;

      const effectiveLang = overrideLanguage || language;
      if (overrideLanguage && overrideLanguage !== language) {
        setLanguage(overrideLanguage);
      }

      setError(null);
      if (!textToSend) setInputText("");

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text: clean,
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);

      try {
        const res = await sendChatMessage({
          sessionId,
          message: clean,
          language: effectiveLang,
          includeAudio: !isMuted,
        });

        const escalated = applyTurnResponse(res);

        if (escalated) {
          stopListening();
          if (!isMuted) {
            const replyLang = res.language || effectiveLang;
            if (res.audioBase64 || res.audioUrl) {
              playReplyAudio(res.audioBase64 || null, res.reply, replyLang, {
                audioUrl: res.audioUrl,
                allowBargeIn: false,
              });
            } else {
              // Play pre-cached emergency 112 clip from backend if chat didn't include audio
              const clipKey = replyLang.startsWith("hi")
                ? "emergency_hi"
                : "emergency_en";
              try {
                const clip = await fetchPrebuiltClip(clipKey);
                playReplyAudio(clip.audioBase64 || null, res.reply, replyLang, {
                  audioUrl: clip.audioUrl,
                  allowBargeIn: false,
                });
              } catch {
                playReplyAudio(null, res.reply, replyLang, {
                  allowBargeIn: false,
                });
              }
            }
          }
        } else if (!isMuted) {
          playReplyAudio(
            res.audioBase64 || null,
            res.reply,
            res.language || effectiveLang,
            { audioUrl: res.audioUrl }
          );
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not reach Aanya backend. Check that your backend server is running."
        );
      } finally {
        setIsSending(false);
      }
    },
    [
      applyTurnResponse,
      emergencyInfo,
      inputText,
      isBusy,
      isMuted,
      language,
      playReplyAudio,
      sessionId,
      stopListening,
    ]
  );

  useEffect(() => {
    handleTranscriptFallbackRef.current = (spokenText: string) => {
      if (!spokenText.trim() || emergencyInfo) return;
      void handleSend(spokenText);
    };
  }, [emergencyInfo, handleSend]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isBusy, partialTranscript]);

  const handleToggleMic = useCallback(() => {
    if (isLocked || isBusy) return;
    setError(null);
    if (isListening) {
      stopListening();
      return;
    }
    stopSpeaking();
    void startListening();
  }, [isBusy, isListening, isLocked, startListening, stopListening, stopSpeaking]);

  const handleLanguageChange = useCallback(
    (nextLang: VoiceLanguage) => {
      if (nextLang === language) return;
      setLanguage(nextLang);
      if (messages.length === 1 && messages[0].id === "welcome" && !sessionId) {
        setMessages([getInitialGreeting(nextLang)]);
      }
    },
    [language, messages, sessionId]
  );

  const handleReset = useCallback(() => {
    stopListening();
    stopSpeaking();
    if (sessionId) {
      void endCallSession(sessionId);
    }
    setSessionId(null);
    setMessages([getInitialGreeting(language)]);
    setInputText("");
    setError(null);
    setLatestBooking(null);
    setEmergencyInfo(null);
    setTelemetry(null);
    setSafetyCheck({ status: "clear" });
    setIsSending(false);
  }, [language, sessionId, stopListening, stopSpeaking]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (!prev) stopSpeaking();
      return !prev;
    });
  }, [stopSpeaking]);

  const stateBadge = isLocked
    ? {
        label: "Emergency — Call 112",
        className: "border-red-300 bg-red-100 text-red-900",
        dotClass: "bg-red-600",
      }
    : isBusy
    ? {
        label: "Thinking...",
        className: "border-amber-300 bg-amber-50 text-amber-900",
        dotClass: "bg-amber-500 animate-pulse",
      }
    : isSpeaking
    ? {
        label: "Speaking",
        className: "border-emerald-300 bg-emerald-50 text-emerald-900",
        dotClass: "bg-emerald-600 animate-pulse",
      }
    : isListening
    ? {
        label: isUserSpeaking ? "Listening (hearing you)" : "Listening...",
        className: "border-red-200 bg-red-50 text-red-800",
        dotClass: "bg-red-500 animate-pulse",
      }
    : {
        label: "Ready",
        className: "border-sky-200 bg-sky-50 text-sky-800",
        dotClass: "bg-sky-600",
      };

  const sttMs = telemetry?.sttMs;
  const agentMs = telemetry?.agentMs ?? telemetry?.llmMs;
  const pollyMs = telemetry?.pollyMs ?? telemetry?.ttsMs;
  const redFlagTriggered = safetyCheck.status === "emergency" || isLocked;

  return (
    <div
      className={`flex flex-col bg-white overflow-hidden ${
        compact
          ? "h-full"
          : "rounded-3xl border border-sky-200 shadow-xl shadow-sky-950/5 h-[680px] sm:h-[720px]"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 bg-gradient-to-r from-sky-50 to-emerald-50 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-700 text-white shadow-sm">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">
                Aanya — Winter Care Receptionist
              </h2>
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                Demo data
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {getPipelineLabel(voiceMode)} •{" "}
              {sessionId ? `Call ${sessionId}` : "Ready to talk"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Auto / English / हिन्दी Toggle */}
          <div
            role="group"
            aria-label="Choose voice language"
            className="inline-flex rounded-xl border border-sky-200 bg-white p-0.5 text-xs font-bold"
          >
            <button
              type="button"
              onClick={() => handleLanguageChange("auto")}
              disabled={isBusy}
              className={`rounded-lg px-2 py-1.5 transition ${
                language === "auto"
                  ? "bg-slate-800 text-white shadow-sm"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() => handleLanguageChange("en-IN")}
              disabled={isBusy}
              className={`rounded-lg px-2.5 py-1.5 transition ${
                language === "en-IN"
                  ? "bg-sky-700 text-white shadow-sm"
                  : "text-slate-700 hover:bg-sky-50"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => handleLanguageChange("hi-IN")}
              disabled={isBusy}
              className={`rounded-lg px-2.5 py-1.5 transition ${
                language === "hi-IN"
                  ? "bg-orange-600 text-white shadow-sm"
                  : "text-slate-700 hover:bg-orange-50"
              }`}
            >
              हिन्दी
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            className="rounded-xl p-2 text-slate-600 hover:bg-white/80 transition"
            aria-label={isMuted ? "Unmute Aanya voice" : "Mute Aanya voice"}
            title={isMuted ? "Voice Muted" : "Voice On"}
          >
            {isMuted ? (
              <VolumeX className="h-5 w-5" />
            ) : (
              <Volume2 className="h-5 w-5 text-sky-700" />
            )}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl p-2 text-slate-600 hover:bg-white/80 transition"
            aria-label="Start new call"
            title="New Call"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-600 hover:bg-white/80 transition"
              aria-label="Close receptionist"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Mandatory Disclaimer + 1-line instruction */}
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 space-y-0.5">
        <p className="flex items-center gap-2 text-xs font-bold text-amber-950">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>This is not medical advice. In an emergency call 112.</span>
        </p>
      </div>

      {/* Live State & Latency Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${stateBadge.className}`}
        >
          <span className={`h-2 w-2 rounded-full ${stateBadge.dotClass}`} />
          {stateBadge.label}
        </span>

        <div
          aria-live="polite"
          className={`inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            redFlagTriggered
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-slate-200 bg-slate-50 text-slate-700"
          }`}
        >
          <span>STT {formatMs(sttMs)}</span>
          <span className="opacity-40">|</span>
          <span>Agent {formatMs(agentMs)}</span>
          <span className="opacity-40">|</span>
          <span>Polly {formatMs(pollyMs)}</span>
          <span className="opacity-40">|</span>
          <span
            className={`inline-flex items-center gap-1 font-bold ${
              redFlagTriggered ? "text-red-700" : "text-emerald-700"
            }`}
          >
            {redFlagTriggered ? (
              <ShieldAlert className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            Red-flag check: {redFlagTriggered ? "Triggered" : "Clear"}
          </span>
        </div>
      </div>

      {/* Emergency Call 112 Banner (halts booking in this session) */}
      {emergencyInfo && (
        <div
          role="alert"
          className="border-b-2 border-red-500 bg-red-50 px-4 py-3 text-red-950"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
            <div className="text-sm space-y-1.5">
              <p className="font-extrabold text-red-900">
                Emergency Detected — Call 112 Immediately
              </p>
              <p className="text-xs font-medium text-red-800">
                Booking is halted for this session for your safety. Tap New Call
                to start a fresh session after getting help.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`tel:${emergencyInfo.nationalEmergency}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Call {emergencyInfo.nationalEmergency} / 108
                </a>
                <a
                  href={`tel:${emergencyInfo.emergencyHelpline}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-800"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Helpline: {emergencyInfo.emergencyHelpline}
                </a>
                <a
                  href={`tel:${emergencyInfo.ambulanceDispatch}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-800"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Ambulance: {emergencyInfo.ambulanceDispatch}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmed Booking Banner */}
      {latestBooking && !emergencyInfo && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" />
            <div className="text-sm text-emerald-950">
              <p className="font-extrabold">
                Appointment Confirmed ({latestBooking.bookingId})
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                {latestBooking.patientName} • {latestBooking.doctorName} (
                {latestBooking.specialty}) • {latestBooking.date} at{" "}
                {latestBooking.displayTime}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
        {messages.map((msg, idx) => {
          const showSlots =
            msg.role === "assistant" &&
            !latestBooking &&
            !emergencyInfo &&
            !isBusy &&
            idx === messages.length - 1 &&
            Boolean(msg.offeredSlots && msg.offeredSlots.length > 0);

          return (
            <div key={msg.id} className="space-y-2">
              <div
                className={`flex ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                    msg.role === "user"
                      ? "bg-sky-700 text-white rounded-br-sm"
                      : msg.escalated
                      ? "bg-red-50 border border-red-300 text-red-950 rounded-bl-sm"
                      : "bg-white border border-slate-200 text-slate-900 rounded-bl-sm"
                  }`}
                >
                  <p className="text-[11px] font-bold uppercase tracking-wide opacity-70 mb-1">
                    {msg.role === "user" ? "Caller" : "Aanya"}
                  </p>
                  <p>{msg.text}</p>
                </div>
              </div>

              {showSlots && (
                <div className="flex flex-wrap gap-2 pl-1">
                  {msg.offeredSlots!.map((slot) => (
                    <button
                      key={slot.slotId}
                      type="button"
                      onClick={() => {
                        const typedName = inputText.trim();
                        if (typedName) setInputText("");
                        const messageText = typedName
                          ? `My name is ${typedName}, book ${slot.displayTime}`
                          : `Book ${slot.displayTime} with ${slot.doctorName}`;
                        void handleSend(messageText);
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 shadow-sm transition hover:bg-emerald-100"
                    >
                      <CalendarClock className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>
                        Book {slot.displayTime} • {slot.doctorName}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* Live Partial Captions */}
        {(isListening || partialTranscript) && (
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-dashed border-sky-300 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-sky-700 mb-0.5">
                <Radio className="h-3 w-3 animate-pulse" />
                Live caption
              </p>
              <p className="italic">
                {partialTranscript ||
                  (language === "hi-IN"
                    ? "सुन रही हूँ... बोलिए"
                    : "Listening... speak now")}
              </p>
            </div>
          </div>
        )}

        {isBusy && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-sky-700" />
              <span>Aanya is thinking...</span>
            </div>
          </div>
        )}

        {/* 3 Big One-Click Demo Buttons on Fresh Session */}
        {messages.length === 1 && !isBusy && !isLocked && (
          <div className="pt-2 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              One-click demo scenarios:
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {DEMO_BUTTONS.map((demo) => {
                const style =
                  demo.variant === "emergency"
                    ? "border-red-300 bg-red-50 text-red-950 hover:bg-red-100"
                    : demo.variant === "hi"
                    ? "border-orange-300 bg-orange-50 text-orange-950 hover:bg-orange-100"
                    : "border-sky-300 bg-sky-50 text-sky-950 hover:bg-sky-100";

                return (
                  <button
                    key={demo.id}
                    type="button"
                    onClick={() => void handleSend(demo.prompt, demo.language)}
                    className={`rounded-2xl border-2 px-3.5 py-3 text-left transition shadow-sm ${style}`}
                  >
                    <p className="text-xs font-extrabold flex items-center gap-1.5">
                      {demo.variant === "emergency" && (
                        <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" />
                      )}
                      {demo.label}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-80">
                      {demo.sublabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Error Box */}
      {error && (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 flex items-center justify-between"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="ml-2 rounded p-0.5 font-bold text-red-800 hover:bg-red-100"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Large Tap to Talk + Text Input Area */}
      <div className="border-t border-slate-200 bg-white p-3 space-y-2">
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={handleToggleMic}
            disabled={isBusy || isLocked}
            className={`inline-flex w-full min-h-14 items-center justify-center gap-2.5 rounded-2xl px-6 text-base font-extrabold shadow-sm transition disabled:opacity-50 ${
              isListening
                ? "bg-red-600 text-white animate-pulse hover:bg-red-700"
                : isLocked
                ? "bg-slate-200 text-slate-600 cursor-not-allowed"
                : "bg-sky-700 text-white hover:bg-sky-800"
            }`}
            aria-label={isListening ? "Stop listening" : "Tap to talk"}
          >
            {isListening ? (
              <>
                <MicOff className="h-5 w-5" />
                <span>
                  {isUserSpeaking
                    ? "Listening... (stop speaking to send)"
                    : "Tap to stop listening"}
                </span>
              </>
            ) : (
              <>
                <Mic className="h-5 w-5" />
                <span>
                  {isLocked
                    ? "Session paused — Call 112"
                    : language === "hi-IN"
                    ? "बोलने के लिए टैप करें (Tap to talk)"
                    : "Tap to talk"}
                </span>
              </>
            )}
          </button>
          <p className="text-[11px] text-slate-500">
            Tap the mic, speak in English or हिन्दी, and pause ~1 second when
            finished.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              isLocked
                ? "Session halted after emergency alert. Tap New Call to restart."
                : language === "hi-IN"
                ? "हिन्दी या English में अपने लक्षण लिखें..."
                : "Or type your symptoms or reply here..."
            }
            className="field-input flex-1 disabled:bg-slate-100 disabled:text-slate-500"
            disabled={isBusy || isLocked}
            aria-label="Type your message to Aanya"
          />

          <button
            type="submit"
            disabled={isBusy || isLocked || !inputText.trim()}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 font-bold text-white transition hover:bg-slate-800 disabled:opacity-40"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}

/** Floating drawer wrapper kept compatible with App.tsx */
export function AITriageDrawer() {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-2xl bg-sky-700 px-4 py-3.5 font-bold text-white shadow-xl shadow-sky-950/25 transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-400"
        aria-label="Talk to Aanya Receptionist"
      >
        <Mic className="h-5 w-5" />
        <span className="text-sm">Talk to Aanya</span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end md:items-center md:justify-center pb-[env(safe-area-inset-bottom)]">
      <div
        className="fixed inset-0 bg-black/35 backdrop-blur-sm"
        onClick={() => setIsOpen(false)}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-lg h-[90vh] md:h-[85vh] bg-white rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden animate-slide-up">
        <AnayaReceptionistPanel compact onClose={() => setIsOpen(false)} />
      </div>
    </div>
  );
}

