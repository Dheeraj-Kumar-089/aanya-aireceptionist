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
  Phone,
  Loader2,
  RotateCcw,
  MessageCircle,
  CalendarClock,
} from "lucide-react";
import {
  sendChatMessage,
  type Booking,
  type ClinicSlot,
  type EmergencyContacts,
} from "@/services/triageService";
import {
  listenOnce,
  speakReply,
  stopSpeaking,
} from "@/services/voiceService";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  booking?: Booking | null;
  escalated?: boolean;
  emergencyContacts?: EmergencyContacts;
  offeredSlots?: ClinicSlot[];
}

function extractOfferedSlots(
  reply: string,
  toolCalls?: Array<{ tool: string; result?: unknown }>
): ClinicSlot[] {
  const checkCall = toolCalls?.find((t) => t.tool === "check_availability");
  const result = checkCall?.result as
    | { availableSlots?: ClinicSlot[] }
    | undefined;
  const available = result?.availableSlots || [];
  if (available.length === 0) return [];

  const lowerReply = reply.toLowerCase();
  const mentioned = available.filter((slot) =>
    lowerReply.includes(slot.displayTime.toLowerCase())
  );
  return (mentioned.length > 0 ? mentioned : available).slice(0, 3);
}

const INITIAL_GREETING: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Hello, this is Anaya at Anaya Winter Care Clinic, Delhi. How are you feeling today, and how can I help you?",
};

const QUICK_PROMPTS = [
  "I have fever and cough for two days",
  "Check doctor slots for today",
  "I have chest pain and trouble breathing",
];

export function AnayaReceptionistPanel({
  onClose,
  compact = false,
}: {
  onClose?: () => void;
  compact?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_GREETING]);
  const [inputText, setInputText] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestBooking, setLatestBooking] = useState<Booking | null>(null);
  const [emergencyInfo, setEmergencyInfo] = useState<EmergencyContacts | null>(
    null
  );

  const stopListeningRef = useRef<(() => void) | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  useEffect(() => {
    return () => {
      stopListeningRef.current?.();
      stopSpeaking();
    };
  }, []);

  const handleSend = useCallback(
    async (textToSend?: string) => {
      const clean = (textToSend ?? inputText).trim();
      if (!clean || isSending) return;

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
        const res = await sendChatMessage({ sessionId, message: clean });
        setSessionId(res.sessionId);

        if (res.booking) {
          setLatestBooking(res.booking);
        }
        if (res.escalated) {
          setEmergencyInfo(
            res.emergencyContacts || {
              emergencyHelpline: "08448025624",
              ambulanceDispatch: "09350538741",
              nationalEmergency: "112",
              receptionDesk: "011-22811700",
            }
          );
        }

        const offeredSlots = res.booking
          ? []
          : extractOfferedSlots(res.reply, res.toolCalls);

        const replyMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          booking: res.booking,
          escalated: res.escalated,
          emergencyContacts: res.emergencyContacts,
          offeredSlots,
        };
        setMessages((prev) => [...prev, replyMsg]);
        speakReply(res.reply, { muted: isMuted });
      } catch (err: any) {
        setError(
          err?.message ||
            "Could not reach Anaya backend. Check that your backend server is running."
        );
      } finally {
        setIsSending(false);
      }
    },
    [inputText, isSending, sessionId, isMuted]
  );

  const handleToggleMic = useCallback(() => {
    if (isListening) {
      stopListeningRef.current?.();
      setIsListening(false);
      return;
    }

    setError(null);
    stopSpeaking();
    setIsListening(true);

    stopListeningRef.current = listenOnce({
      onTranscript: (spokenText) => {
        setIsListening(false);
        void handleSend(spokenText);
      },
      onError: (msg) => {
        setError(msg);
        setIsListening(false);
      },
      onEnd: () => {
        setIsListening(false);
      },
    });
  }, [isListening, handleSend]);

  const handleReset = useCallback(() => {
    stopListeningRef.current?.();
    stopSpeaking();
    setIsListening(false);
    setSessionId(null);
    setMessages([INITIAL_GREETING]);
    setInputText("");
    setError(null);
    setLatestBooking(null);
    setEmergencyInfo(null);
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (!prev) stopSpeaking();
      return !prev;
    });
  }, []);

  return (
    <div
      className={`flex flex-col bg-white overflow-hidden ${
        compact
          ? "h-full"
          : "rounded-3xl border border-sky-200 shadow-xl shadow-sky-950/5 h-[620px] sm:h-[660px]"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-sky-100 bg-gradient-to-r from-sky-50 to-emerald-50 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-700 text-white shadow-sm">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Anaya — Winter Care Receptionist
            </h2>
            <p className="text-xs text-slate-600">
              English Voice &amp; Text • {sessionId ? `Call ${sessionId}` : "Ready"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleMute}
            className="rounded-xl p-2 text-slate-600 hover:bg-white/80 transition"
            aria-label={isMuted ? "Unmute Anaya voice" : "Mute Anaya voice"}
            title={isMuted ? "Voice Muted" : "Voice On"}
          >
            {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5 text-sky-700" />}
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

      {/* Mandatory Medical Disclaimer */}
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2">
        <p className="flex items-center gap-2 text-xs font-semibold text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>Anaya does not diagnose. For emergencies, call the emergency number.</span>
        </p>
      </div>

      {/* Emergency Escalation Banner */}
      {emergencyInfo && (
        <div
          role="alert"
          className="border-b-2 border-red-400 bg-red-50 px-4 py-3 text-red-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
            <div className="text-sm">
              <p className="font-extrabold text-red-900">
                Emergency Escalated — Call Immediately
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                <a
                  href={`tel:${emergencyInfo.nationalEmergency}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white"
                >
                  <Phone className="h-3.5 w-3.5" />
                  National: {emergencyInfo.nationalEmergency} / 108
                </a>
                <a
                  href={`tel:${emergencyInfo.emergencyHelpline}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-red-300 px-3 py-1 text-xs font-bold text-red-800"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Helpline: {emergencyInfo.emergencyHelpline}
                </a>
                <a
                  href={`tel:${emergencyInfo.ambulanceDispatch}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-red-300 px-3 py-1 text-xs font-bold text-red-800"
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
                {latestBooking.patientName} • {latestBooking.doctorName} ({latestBooking.specialty}) •{" "}
                {latestBooking.date} at {latestBooking.displayTime}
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
            !isSending &&
            idx === messages.length - 1 &&
            Boolean(msg.offeredSlots && msg.offeredSlots.length > 0);

          return (
            <div key={msg.id} className="space-y-2">
              <div
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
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
                    {msg.role === "user" ? "Caller" : "Anaya"}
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

        {isSending && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-sky-700" />
              <span>Anaya is replying...</span>
            </div>
          </div>
        )}

        {/* Quick Starter Chips on first message */}
        {messages.length === 1 && !isSending && (
          <div className="pt-2">
            <p className="text-xs font-semibold text-slate-500 mb-2">
              Try saying or tapping:
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSend(prompt)}
                  className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-50 transition"
                >
                  {prompt}
                </button>
              ))}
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
            className="ml-2 font-bold text-red-800"
          >
            ×
          </button>
        </div>
      )}

      {/* Voice + Text Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="border-t border-slate-200 bg-white p-3 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={handleToggleMic}
          disabled={isSending}
          className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl px-4 font-bold transition ${
            isListening
              ? "bg-red-600 text-white animate-pulse"
              : "border border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100"
          }`}
          aria-label={isListening ? "Stop listening" : "Speak in English"}
        >
          {isListening ? (
            <>
              <MicOff className="h-5 w-5" />
              <span className="hidden sm:inline">Listening...</span>
            </>
          ) : (
            <>
              <Mic className="h-5 w-5" />
              <span className="hidden sm:inline">Speak</span>
            </>
          )}
        </button>

        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Type your symptoms or reply in English..."
          className="field-input flex-1"
          disabled={isSending}
          aria-label="Type your message to Anaya"
        />

        <button
          type="submit"
          disabled={isSending || !inputText.trim()}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-4 font-bold text-white transition hover:bg-sky-800 disabled:opacity-50"
          aria-label="Send message"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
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
        aria-label="Talk to Anaya Receptionist"
      >
        <Mic className="h-5 w-5" />
        <span className="text-sm">Talk to Anaya</span>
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
      <div className="relative w-full max-w-lg h-[90vh] md:h-[82vh] bg-white rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden animate-slide-up">
        <AnayaReceptionistPanel compact onClose={() => setIsOpen(false)} />
      </div>
    </div>
  );
}

