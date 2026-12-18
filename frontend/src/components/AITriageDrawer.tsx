import { useState, useRef, useEffect, useCallback, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  DEFAULT_EMERGENCY_CONTACTS,
  hasLocalRedFlag,
  notifyCallDisconnect,
  sendChatMessage,
} from "@/services/triageService";
import { useAanyaVoice } from "@/hooks/useAanyaVoice";
import type {
  BookingRecord,
  ChatApiResponse,
  ChatMessage,
  EmergencyContacts,
  SafetyCheckStatus,
  TelemetryMetrics,
  VoiceLanguage,
} from "@/types";

interface AITriageDrawerProps {
  inline?: boolean;
  onBookingOrEscalation?: () => void;
}

const DEMO_SCENARIOS = [
  {
    id: "en-booking",
    label: "Demo 1: Ramesh (EN Fever)",
    language: "en-IN" as VoiceLanguage,
    message:
      "Hi, I'm Ramesh, 68 years old. I've had fever and cough for 2 days and need a doctor today.",
  },
  {
    id: "hi-booking",
    label: "Demo 2: रमेश (Hindi बुखार)",
    language: "hi-IN" as VoiceLanguage,
    message:
      "नमस्ते, मेरा नाम रमेश है, उम्र 68 साल। मुझे दो दिन से बुखार और खांसी है, आज डॉक्टर से मिलना है।",
  },
  {
    id: "emergency",
    label: "Demo 3: Chest Pain (Emergency)",
    language: "en-IN" as VoiceLanguage,
    message: "Suddenly having severe chest pain and trouble breathing!",
  },
];

export function AITriageDrawer({
  inline = false,
  onBookingOrEscalation,
}: AITriageDrawerProps) {
  const [isOpen, setIsOpen] = useState(inline);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hello, this is Aanya at City Hospital Winter Care Desk. How are you feeling today? आप हिंदी या अंग्रेज़ी में बात कर सकते हैं।",
      timestamp: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState("");
  const [language, setLanguage] = useState<VoiceLanguage>("auto");
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emergencyContacts, setEmergencyContacts] =
    useState<EmergencyContacts | null>(null);
  const [latestBooking, setLatestBooking] = useState<BookingRecord | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryMetrics>({
    sttMs: 0,
    llmMs: 0,
    ttsMs: 0,
  });
  const [safetyStatus, setSafetyStatus] = useState<SafetyCheckStatus>({
    status: "clear",
  });

  const bottomRef = useRef<HTMLDivElement>(null);
  const sessionResolvedRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Abnormal mid-call disconnect watchdog on tab unload
  useEffect(() => {
    const handleUnload = () => {
      if (sessionId && !sessionResolvedRef.current) {
        notifyCallDisconnect(sessionId, "Caller closed tab mid-triage");
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [sessionId]);

  const applyResponseToState = useCallback(
    (res: ChatApiResponse, userTranscript?: string) => {
      if (res.sessionId) setSessionId(res.sessionId);
      if (res.telemetry) setTelemetry(res.telemetry);
      if (res.safetyCheck) setSafetyStatus(res.safetyCheck);

      if (res.escalated) {
        sessionResolvedRef.current = true;
        setEmergencyContacts(res.emergencyContacts || DEFAULT_EMERGENCY_CONTACTS);
        setSafetyStatus({
          status: "emergency",
          category: res.safetyCheck?.category || "medical_emergency",
          matchedTriggers: res.safetyCheck?.matchedTriggers || [],
        });
      }
      if (res.booking) {
        sessionResolvedRef.current = true;
        setLatestBooking(res.booking);
      }
      if (res.escalated || res.booking) {
        onBookingOrEscalation?.();
      }

      const additions: ChatMessage[] = [];
      if (userTranscript) {
        additions.push({
          id: `user-${Date.now()}`,
          role: "user",
          text: userTranscript,
          timestamp: new Date().toISOString(),
        });
      }
      additions.push({
        id: `assistant-${Date.now() + 1}`,
        role: "assistant",
        text: res.reply,
        timestamp: new Date().toISOString(),
        escalated: res.escalated,
        booking: res.booking ?? null,
      });

      setMessages((prev) => [...prev, ...additions]);
    },
    [onBookingOrEscalation]
  );

  const submitMessageRef = useRef<
    ((rawText: string, langOverride?: VoiceLanguage) => Promise<void>) | null
  >(null);

  const {
    isListening,
    isSpeaking,
    partialTranscript,
    startListening,
    stopListening,
    stopSpeaking,
    playReplyAudio,
  } = useAanyaVoice({
    sessionId,
    language,
    voiceOutputEnabled,
    onVoiceTurnResult: (data) => {
      applyResponseToState(data, data.transcript);
    },
    onTranscriptFallback: (transcript) => {
      void submitMessageRef.current?.(transcript);
    },
    onError: (msg) => setError(msg),
  });

  const submitMessage = useCallback(
    async (rawText: string, langOverride?: VoiceLanguage) => {
      const clean = rawText.trim();
      if (!clean || isLoading) return;

      stopSpeaking();
      setError(null);
      setInput("");

      if (hasLocalRedFlag(clean)) {
        setEmergencyContacts(DEFAULT_EMERGENCY_CONTACTS);
        setSafetyStatus({ status: "emergency" });
      }

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        text: clean,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const res = await sendChatMessage({
          sessionId,
          message: clean,
          language: langOverride || language,
          includeAudio: voiceOutputEnabled,
        });
        applyResponseToState(res);
        playReplyAudio(res.audioBase64, res.reply, res.language);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not connect to backend. Check that server is running on port 3000."
        );
      } finally {
        setIsLoading(false);
      }
    },
    [
      applyResponseToState,
      isLoading,
      language,
      playReplyAudio,
      sessionId,
      stopSpeaking,
      voiceOutputEnabled,
    ]
  );

  submitMessageRef.current = submitMessage;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitMessage(input);
  };

  const handleMicToggle = () => {
    if (isListening) {
      void stopListening();
    } else {
      void startListening();
    }
  };

  const handleReset = () => {
    stopSpeaking();
    if (isListening) void stopListening();
    sessionResolvedRef.current = false;
    setSessionId(null);
    setEmergencyContacts(null);
    setLatestBooking(null);
    setError(null);
    setSafetyStatus({ status: "clear" });
    setTelemetry({ sttMs: 0, llmMs: 0, ttsMs: 0 });
    setMessages([
      {
        id: "welcome-reset",
        role: "assistant",
        text: "Hello, this is Aanya at City Hospital Winter Care Desk. How are you feeling today? आप हिंदी या अंग्रेज़ी में बात कर सकते हैं।",
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  if (!inline && !isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-50 inline-flex items-center gap-2 rounded-2xl bg-[#15803D] px-5 py-4 font-bold text-white shadow-xl shadow-green-900/20 transition hover:bg-green-800"
        aria-label="Talk to Aanya"
      >
        <Mic className="h-5 w-5" />
        <span>Talk to Aanya</span>
      </button>
    );
  }

  const cardContent = (
    <div
      className={`flex flex-col overflow-hidden bg-white ${
        inline
          ? "h-[680px] w-full rounded-3xl border border-emerald-100 shadow-lg"
          : "relative h-[90vh] w-full max-w-lg rounded-t-3xl shadow-2xl md:h-[85vh]"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-[#15803D]">
            <Mic className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold text-slate-900 leading-tight">
              Aanya — Winter Care Desk
            </p>
            <p className="text-xs text-slate-500">
              100% AWS · Transcribe + Bedrock + Polly Kajal
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Voice language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as VoiceLanguage)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700"
          >
            <option value="auto">Auto (EN / HI)</option>
            <option value="en-IN">English (IN)</option>
            <option value="hi-IN">Hindi (IN)</option>
          </select>
          <button
            type="button"
            onClick={() => {
              if (voiceOutputEnabled) stopSpeaking();
              setVoiceOutputEnabled((v) => !v);
            }}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label={voiceOutputEnabled ? "Mute voice reply" : "Enable voice reply"}
          >
            {voiceOutputEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Start new conversation"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          {!inline && (
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Latency & Safety Telemetry Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-1.5 text-[11px] font-semibold">
        <div className="flex items-center gap-2 text-slate-600">
          <Activity className="h-3.5 w-3.5 text-emerald-700" />
          <span>
            STT {telemetry.sttMs}ms · Bedrock {telemetry.llmMs}ms · Polly{" "}
            {telemetry.ttsMs}ms
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
            safetyStatus.status === "emergency"
              ? "bg-red-100 text-red-800"
              : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {safetyStatus.status === "emergency" ? (
            <>
              <ShieldAlert className="h-3 w-3" />
              Red-Flag: ESCALATED
            </>
          ) : (
            <>
              <ShieldCheck className="h-3 w-3" />
              Red-Flag Check: Clear
            </>
          )}
        </span>
      </div>

      {/* Medical Disclaimer */}
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            Aanya does not diagnose. For emergencies, call 112, 108, 08448025624, or 09350538741.
          </span>
        </div>
      </div>

      {/* Emergency Escalation Banner */}
      {emergencyContacts && (
        <div
          role="alert"
          className="border-b-2 border-red-300 bg-red-50 px-4 py-3 text-red-900"
        >
          <div className="flex items-start gap-2.5">
            <PhoneCall className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
            <div className="text-sm">
              <p className="font-extrabold">
                Emergency Escalated — Call Immediately:
              </p>
              <p className="mt-1 font-bold">
                National: {emergencyContacts.nationalEmergency} · Emergency:{" "}
                {emergencyContacts.emergencyHelpline} · Ambulance:{" "}
                {emergencyContacts.ambulanceDispatch}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Confirmed Booking Banner */}
      {latestBooking && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-950">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>
              Booked ({latestBooking.bookingId}): {latestBooking.doctorName} ·{" "}
              {latestBooking.displayTime}
            </span>
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-base leading-relaxed ${
                msg.role === "user"
                  ? "bg-[#15803D] text-white"
                  : msg.escalated
                  ? "border border-red-300 bg-red-50 text-red-950"
                  : "border border-slate-200 bg-slate-50 text-slate-900"
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}
        {partialTranscript && (
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl border border-dashed border-emerald-400 bg-emerald-50/70 px-4 py-2 text-sm italic text-emerald-900">
              Listening: {partialTranscript}
            </div>
          </div>
        )}
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-[#15803D]" />
            <span>Aanya is checking...</span>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 3 One-Click Ramesh Demo Chips */}
      <div className="border-t border-slate-100 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 mr-1">
            <Sparkles className="h-3 w-3 text-[#15803D]" />
            Quick Demo:
          </span>
          {DEMO_SCENARIOS.map((demo) => (
            <button
              key={demo.id}
              type="button"
              disabled={isLoading}
              onClick={() => void submitMessage(demo.message, demo.language)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                demo.id === "emergency"
                  ? "border border-red-200 bg-red-50 text-red-800 hover:bg-red-100"
                  : "border border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50"
              }`}
            >
              {demo.label}
            </button>
          ))}
        </div>
      </div>

      {/* Input Controls */}
      <form
        onSubmit={handleFormSubmit}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={isLoading}
            className={`inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-4 font-bold transition ${
              isListening
                ? "bg-red-600 text-white animate-pulse"
                : isSpeaking
                ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "border border-emerald-200 bg-emerald-50 text-[#15803D] hover:bg-emerald-100"
            }`}
            aria-label={isListening ? "Stop microphone" : "Speak into microphone"}
          >
            {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            <span>
              {isListening ? "Stop" : isSpeaking ? "Barge-in" : "Speak"}
            </span>
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type in English or Hindi..."
            className="field-input flex-1"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="primary-button px-4"
            aria-label="Send message"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
      </form>
    </div>
  );

  if (inline) return cardContent;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-sm md:items-center">
      {cardContent}
    </div>
  );
}
