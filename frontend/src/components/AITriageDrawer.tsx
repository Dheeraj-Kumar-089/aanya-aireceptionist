"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowCounterClockwise,
  CalendarCheck,
  CheckCircle,
  Headset,
  Microphone,
  MicrophoneSlash,
  PaperPlaneRight,
  Phone,
  ShieldWarning,
  SpeakerHigh,
  SpeakerSlash,
  Warning,
  X,
} from "@phosphor-icons/react";
import {
  endCallSession,
  fetchPrebuiltClip,
  sendChatMessage,
  type Booking,
  type ClinicSlot,
  type EmergencyContacts,
} from "@/services/triageService";
import { useAanyaVoice } from "@/hooks/useAanyaVoice";
import {
  ClinicalSquareBars,
  GsapStaggerGroup,
  LivePulseSquare,
  MotionTabs,
  SWISS_EASE,
  TactileButton,
  TypewriterText,
  VoiceWaveform,
  type WaveformMode,
} from "@/components/motion/MotionPrimitives";
import type {
  ChatApiResponse,
  ChatToolCallSummary,
  VoiceLanguage,
} from "@/types/triage";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  animateTyping?: boolean;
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
    id: `welcome-${language}`,
    role: "assistant",
    animateTyping: true,
    text:
      language === "hi-IN"
        ? "नमस्ते, मैं आन्‍या बोल रही हूँ, Aanya Winter Care Clinic से। आज आपको क्या परेशानी हो रही है और मैं आपकी क्या मदद कर सकती हूँ?"
        : "Hello, this is Aanya at Aanya Winter Care Clinic. How are you feeling today, and how can I help you?",
  };
}

const DEMO_BUTTONS: Array<{
  id: string;
  index: string;
  label: string;
  sublabel: string;
  language: VoiceLanguage;
  prompt: string;
  variant: "en" | "hi" | "emergency";
}> = [
  {
    id: "demo-en",
    index: "01",
    label: "English Booking",
    sublabel: "Fever & cough · Book slot",
    language: "en-IN",
    prompt: "I have fever and cough for two days and want to book a doctor slot today.",
    variant: "en",
  },
  {
    id: "demo-hi",
    index: "02",
    label: "हिन्दी बुकिंग",
    sublabel: "बुखार और खांसी · स्लॉट बुक",
    language: "hi-IN",
    prompt: "मुझे दो दिन से बुखार और खांसी है, आज डॉक्टर का समय बुक करना है।",
    variant: "hi",
  },
  {
    id: "demo-emergency",
    index: "03",
    label: "Chest Pain Emergency",
    sublabel: "Emergency alert · Call 112",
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
  const [cancelledBanner, setCancelledBanner] = useState<Booking | null>(null);
  const [emergencyInfo, setEmergencyInfo] = useState<EmergencyContacts | null>(
    null
  );

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isLocked = Boolean(emergencyInfo);

  const applyTurnResponse = useCallback(
    (
      res: ChatApiResponse & { transcript?: string; isInterrupt?: boolean },
      options?: { appendTranscriptAsUser?: boolean }
    ) => {
      if (res.sessionId) {
        setSessionId(res.sessionId);
      }

      const escalated = Boolean(res.escalated || res.isInterrupt);

      const cancelToolHit = res.toolCalls?.find(
        (t) => t.tool === "cancelBooking" && (t.result as { success?: boolean } | undefined)?.success
      );
      const cancelledRecord =
        res.cancelledBooking ||
        ((cancelToolHit?.result as { booking?: Booking } | undefined)?.booking ?? null);

      if (cancelledRecord || cancelToolHit) {
        setLatestBooking(null);
        setCancelledBanner(cancelledRecord || null);
      } else if (res.rescheduledBooking) {
        setCancelledBanner(null);
        setLatestBooking(res.rescheduledBooking);
      } else if (res.booking) {
        setCancelledBanner(null);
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
          animateTyping: true,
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
    startListening,
    stopListening,
    cancelProcessing,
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
    autoContinueAfterReply: !isLocked && !isMuted,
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
          stopListening({ endConversation: true });
          if (!isMuted) {
            const replyLang = res.language || effectiveLang;
            if (res.audioBase64 || res.audioUrl) {
              playReplyAudio(res.audioBase64 || null, res.reply, replyLang, {
                audioUrl: res.audioUrl,
                allowBargeIn: false,
              });
            } else {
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
            : "Unable to connect to Aanya right now. Please try again in a moment."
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
    const container = messagesContainerRef.current;
    if (!container) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isBusy, partialTranscript]);

  const handleToggleMic = useCallback(() => {
    if (isLocked) return;
    setError(null);
    if (isProcessing) {
      cancelProcessing();
      setIsSending(false);
      return;
    }
    if (isSending) return;
    if (isListening) {
      void stopListening({ endConversation: true });
      return;
    }
    stopSpeaking();
    void startListening();
  }, [
    cancelProcessing,
    isListening,
    isLocked,
    isProcessing,
    isSending,
    startListening,
    stopListening,
    stopSpeaking,
  ]);

  const handleLanguageChange = useCallback(
    (nextLang: VoiceLanguage) => {
      if (nextLang === language) return;
      setLanguage(nextLang);
      if (
        messages.length === 1 &&
        messages[0].id.startsWith("welcome") &&
        !sessionId
      ) {
        setMessages([getInitialGreeting(nextLang)]);
      }
    },
    [language, messages, sessionId]
  );

  const handleReset = useCallback(() => {
    cancelProcessing();
    stopListening({ endConversation: true });
    stopSpeaking();
    if (sessionId) {
      void endCallSession(sessionId);
    }
    setSessionId(null);
    setMessages([getInitialGreeting(language)]);
    setInputText("");
    setError(null);
    setLatestBooking(null);
    setCancelledBanner(null);
    setEmergencyInfo(null);
    setIsSending(false);
  }, [cancelProcessing, language, sessionId, stopListening, stopSpeaking]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (!prev) stopSpeaking();
      return !prev;
    });
  }, [stopSpeaking]);

  const waveformMode: WaveformMode = isBusy
    ? "thinking"
    : isSpeaking
    ? "speaking"
    : isListening
    ? isUserSpeaking
      ? "hearing"
      : "listening"
    : "idle";

  const stateBadge = isLocked
    ? {
        label: "EMERGENCY · 112",
        className: "border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]",
        squareClass: "bg-[#B91C1C]",
        pulse: true,
      }
    : isBusy
    ? {
        label: "THINKING",
        className: "border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]",
        squareClass: "bg-[#D97706]",
        pulse: true,
      }
    : isSpeaking
    ? {
        label: "SPEAKING",
        className: "border-[#15803D]/40 bg-[#F0FDF4] text-[#15803D]",
        squareClass: "bg-[#15803D]",
        pulse: true,
      }
    : isListening
    ? {
        label: isUserSpeaking ? "HEARING YOU" : "LISTENING",
        className: "border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]",
        squareClass: "bg-[#B91C1C]",
        pulse: true,
      }
    : {
        label: "READY",
        className: "border-[#15803D]/35 bg-[#F0FDF4] text-[#15803D]",
        squareClass: "bg-[#15803D]",
        pulse: false,
      };

  return (
    <div
      className={`flex flex-col bg-white overflow-hidden ${
        compact ? "h-full" : "h-[620px] lg:h-[680px]"
      }`}
    >
      {/* Console Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2DDD6] bg-white px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-8 w-8 shrink-0 place-items-center bg-[#0F291E] text-white">
            <Headset size={16} weight="regular" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[13px] font-semibold tracking-[0.01em] text-[#0F172A]">
                Aanya Voice Console
              </h2>
              <span className={`clinic-badge py-[1px] ${stateBadge.className}`}>
                <LivePulseSquare
                  colorClass={stateBadge.squareClass}
                  active={stateBadge.pulse}
                  className="h-1.5 w-1.5"
                />
                {stateBadge.label}
              </span>
            </div>
            <p className="text-[11px] text-[#64748B]">
              {sessionId
                ? `Active visit inquiry · Ref ${sessionId}`
                : "English & हिन्दी voice receptionist"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <MotionTabs<VoiceLanguage>
            layoutId="aanya-lang-tabs"
            variant="dark"
            size="sm"
            ariaLabel="Choose voice language"
            value={language}
            onChange={handleLanguageChange}
            options={[
              { value: "auto", label: "AUTO", disabled: isBusy },
              { value: "en-IN", label: "EN", disabled: isBusy },
              { value: "hi-IN", label: "हिन्दी", disabled: isBusy },
            ]}
          />

          <TactileButton
            variant="ghost"
            size="sm"
            onClick={handleToggleMute}
            aria-label={isMuted ? "Unmute Aanya voice" : "Mute Aanya voice"}
            title={isMuted ? "Voice Muted" : "Voice On"}
            className="w-8 px-0"
          >
            {isMuted ? (
              <SpeakerSlash size={15} weight="regular" className="text-[#64748B]" />
            ) : (
              <SpeakerHigh size={15} weight="regular" className="text-[#15803D]" />
            )}
          </TactileButton>

          <TactileButton
            variant="ghost"
            size="sm"
            onClick={handleReset}
            aria-label="Start new call"
            title="New Call"
            className="w-8 px-0"
          >
            <ArrowCounterClockwise size={15} weight="regular" />
          </TactileButton>

          {onClose && (
            <TactileButton
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close receptionist"
              className="w-8 px-0"
            >
              <X size={15} weight="regular" />
            </TactileButton>
          )}
        </div>
      </div>

      {/* Guidance Strip */}
      <div className="border-b border-[#D2DDD6] bg-[#F4F7F5] px-4 py-1.5">
        <span className="text-[11px] text-[#475569]">
          Speak naturally in English or हिन्दी to check symptoms or book a visit.
        </span>
      </div>

      {/* Emergency Call 112 Banner */}
      <AnimatePresence>
        {emergencyInfo && (
          <motion.div
            key="emergency-banner"
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: SWISS_EASE }}
            className="overflow-hidden border-b border-[#B91C1C]/40 border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2]"
          >
            <div className="px-4 py-3 text-[#7F1D1D]">
              <div className="flex items-start gap-2.5">
                <ShieldWarning
                  size={18}
                  weight="fill"
                  className="mt-0.5 shrink-0 text-[#B91C1C]"
                  aria-hidden="true"
                />
                <div className="space-y-2">
                  <div>
                    <p className="text-[12.5px] font-semibold uppercase tracking-[0.03em] text-[#B91C1C]">
                      Emergency Detected — Call 112 Immediately
                    </p>
                    <p className="text-[12px] text-[#7F1D1D]">
                      Booking is halted for this session. Reset after obtaining emergency care.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`tel:${emergencyInfo.nationalEmergency}`}
                      className="inline-flex h-8 items-center gap-1.5 bg-[#B91C1C] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#991B1B]"
                    >
                      <Phone size={13} weight="fill" aria-hidden="true" />
                      <span className="clinic-mono">
                        {emergencyInfo.nationalEmergency} / 108
                      </span>
                    </a>
                    <a
                      href={`tel:${emergencyInfo.emergencyHelpline}`}
                      className="inline-flex h-8 items-center gap-1.5 border border-[#B91C1C]/40 bg-white px-3 text-[11.5px] font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2]"
                    >
                      <Phone size={13} aria-hidden="true" />
                      <span className="clinic-mono">
                        {emergencyInfo.emergencyHelpline}
                      </span>
                    </a>
                    <a
                      href={`tel:${emergencyInfo.ambulanceDispatch}`}
                      className="inline-flex h-8 items-center gap-1.5 border border-[#B91C1C]/40 bg-white px-3 text-[11.5px] font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2]"
                    >
                      <Phone size={13} aria-hidden="true" />
                      <span className="clinic-mono">
                        {emergencyInfo.ambulanceDispatch}
                      </span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cancelled Booking Banner */}
      <AnimatePresence>
        {cancelledBanner && !latestBooking && !emergencyInfo && (
          <motion.div
            key="cancelled-banner"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: SWISS_EASE }}
            className="overflow-hidden border-b border-[#64748B]/40 border-l-[3px] border-l-[#475569] bg-[#F4F7F5]"
          >
            <div className="flex items-start justify-between gap-2.5 px-4 py-2.5">
              <div className="text-[12px] text-[#0F172A]">
                <p className="font-semibold">
                  Appointment Cancelled{" "}
                  <span className="clinic-mono ml-1 text-[11px] font-medium text-[#475569]">
                    {cancelledBanner.bookingId}
                  </span>
                </p>
                <p className="mt-0.5 text-[#475569]">
                  {cancelledBanner.patientName} · {cancelledBanner.doctorName} ·{" "}
                  <span className="clinic-mono">{cancelledBanner.date}</span> at{" "}
                  <span className="clinic-mono">{cancelledBanner.displayTime}</span>{" "}
                  — slot released
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelledBanner(null)}
                className="p-0.5 text-[#64748B] hover:text-[#0F172A]"
                aria-label="Dismiss cancelled banner"
              >
                <X size={13} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirmed Booking Banner */}
      <AnimatePresence>
        {latestBooking && !emergencyInfo && (
          <motion.div
            key="booking-banner"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: SWISS_EASE }}
            className="overflow-hidden border-b border-[#15803D]/30 border-l-[3px] border-l-[#15803D] bg-[#F0FDF4]"
          >
            <div className="flex items-start gap-2.5 px-4 py-2.5">
              <CheckCircle
                size={16}
                weight="fill"
                className="mt-0.5 shrink-0 text-[#15803D]"
                aria-hidden="true"
              />
              <div className="text-[12px] text-[#14532D]">
                <p className="font-semibold">
                  {latestBooking.rescheduledAt
                    ? "Appointment Rescheduled"
                    : "Appointment Confirmed"}{" "}
                  <span className="clinic-mono ml-1 text-[11px] font-medium text-[#15803D]">
                    {latestBooking.bookingId}
                  </span>
                </p>
                <p className="mt-0.5 text-[#166534]">
                  {latestBooking.patientName} · {latestBooking.doctorName} ({latestBooking.specialty}) ·{" "}
                  <span className="clinic-mono">{latestBooking.date}</span> at{" "}
                  <span className="clinic-mono font-semibold">{latestBooking.displayTime}</span>
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Transcript / Messages Area */}
      <div
        ref={messagesContainerRef}
        className="flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#F8FBF9] p-4"
      >
        <AnimatePresence initial={false}>
          {messages.map((msg, idx) => {
            const isLast = idx === messages.length - 1;
            const showSlots =
              msg.role === "assistant" &&
              !latestBooking &&
              !emergencyInfo &&
              !isBusy &&
              isLast &&
              Boolean(msg.offeredSlots && msg.offeredSlots.length > 0);

            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: SWISS_EASE }}
                className="space-y-2"
              >
                <div
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[86%] border px-3.5 py-2.5 text-[13px] leading-[1.55] ${
                      msg.role === "user"
                        ? "border-[#0F291E] bg-[#0F291E] text-white"
                        : msg.escalated
                        ? "border-[#B91C1C]/40 border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2] text-[#7F1D1D]"
                        : "border-[#D2DDD6] border-l-[3px] border-l-[#15803D] bg-white text-[#0F172A]"
                    }`}
                  >
                    <p
                      className={`clinic-mono mb-1 text-[10px] font-semibold uppercase tracking-[0.07em] ${
                        msg.role === "user"
                          ? "text-[#86EFAC]"
                          : msg.escalated
                          ? "text-[#B91C1C]"
                          : "text-[#15803D]"
                      }`}
                    >
                      {msg.role === "user" ? "YOU" : "AANYA · RECEPTIONIST"}
                    </p>
                    <p>
                      {msg.role === "assistant" && msg.animateTyping && isLast ? (
                        <TypewriterText text={msg.text} speedMs={14} />
                      ) : (
                        msg.text
                      )}
                    </p>
                  </div>
                </div>

                {showSlots && (
                  <div className="flex flex-wrap gap-2 pl-1">
                    {msg.offeredSlots!.map((slot) => (
                      <TactileButton
                        key={slot.slotId}
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const typedName = inputText.trim();
                          if (typedName) setInputText("");
                          const messageText = typedName
                            ? `My name is ${typedName}, book ${slot.displayTime}`
                            : `Book ${slot.displayTime} with ${slot.doctorName}`;
                          void handleSend(messageText);
                        }}
                        className="border-[#15803D]/40 bg-[#F0FDF4] text-[#14532D] hover:bg-[#DCFCE7] hover:border-[#15803D]"
                      >
                        <CalendarCheck size={14} weight="regular" className="text-[#15803D]" />
                        <span className="clinic-mono">{slot.displayTime}</span>
                        <span className="text-[#166534]">· {slot.doctorName}</span>
                      </TactileButton>
                    ))}
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Live Partial Captions */}
        <AnimatePresence>
          {(isListening || partialTranscript) && (
            <motion.div
              key="partial-caption"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex justify-end"
            >
              <div className="max-w-[86%] border border-dashed border-[#15803D]/60 bg-[#ECFDF5] px-3.5 py-2 text-[12.5px] text-[#14532D]">
                <p className="clinic-mono mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#15803D]">
                  <LivePulseSquare colorClass="bg-[#15803D]" active className="h-1.5 w-1.5" />
                  Live Caption
                </p>
                <p className="italic">
                  {partialTranscript ||
                    (language === "hi-IN"
                      ? "सुन रही हूँ... बोलिए"
                      : "Listening... speak now")}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Processing Indicator */}
        <AnimatePresence>
          {isBusy && (
            <motion.div
              key="thinking-indicator"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex justify-start"
            >
              <div className="inline-flex items-center gap-2.5 border border-[#D2DDD6] border-l-[3px] border-l-[#D97706] bg-white px-3.5 py-2 text-[12px] text-[#475569]">
                <ClinicalSquareBars colorClass="bg-[#15803D]" />
                <span className="clinic-mono text-[11px] uppercase tracking-[0.04em]">
                  Aanya is processing...
                </span>
                {isProcessing && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelProcessing();
                      setIsSending(false);
                    }}
                    className="ml-1 border border-[#B91C1C]/40 bg-[#FEF2F2] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#B91C1C] transition-colors hover:bg-[#FEE2E2]"
                  >
                    Stop
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 3 One-Click Demo Scenario Cards (GSAP staggered) */}
        {messages.length === 1 && !isBusy && !isLocked && (
          <div className="pt-3">
            <p className="clinic-section-kicker mb-2">
              Quick Demo Scenarios
            </p>
            <GsapStaggerGroup className="grid gap-2 sm:grid-cols-3">
              {DEMO_BUTTONS.map((demo) => {
                const style =
                  demo.variant === "emergency"
                    ? "border-l-[3px] border-l-[#B91C1C] bg-white hover:bg-[#FEF2F2]"
                    : demo.variant === "hi"
                    ? "border-l-[3px] border-l-[#D97706] bg-white hover:bg-[#FFFBEB]"
                    : "border-l-[3px] border-l-[#15803D] bg-white hover:bg-[#ECFDF5]";

                return (
                  <motion.button
                    key={demo.id}
                    data-stagger-item
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.985 }}
                    onClick={() => void handleSend(demo.prompt, demo.language)}
                    className={`group flex flex-col items-start border border-[#D2DDD6] p-3 text-left transition-colors ${style}`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="clinic-mono text-[10px] font-medium text-[#64748B]">
                        {demo.index}
                      </span>
                      {demo.variant === "emergency" && (
                        <ShieldWarning
                          size={14}
                          weight="fill"
                          className="text-[#B91C1C]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="mt-1 text-[12px] font-semibold text-[#0F172A]">
                      {demo.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#475569]">
                      {demo.sublabel}
                    </p>
                  </motion.button>
                );
              })}
            </GsapStaggerGroup>
          </div>
        )}
      </div>

      {/* Error Strip */}
      <AnimatePresence>
        {error && (
          <motion.div
            key="error-strip"
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="flex items-center justify-between border-t border-[#B91C1C]/40 bg-[#FEF2F2] px-4 py-2 text-[12px] font-medium text-[#B91C1C]"
          >
            <span className="flex items-center gap-2">
              <Warning size={14} weight="fill" aria-hidden="true" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="ml-2 p-0.5 text-[#B91C1C] hover:bg-[#FEE2E2]"
              aria-label="Dismiss error"
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Docked Input Console */}
      <div className="space-y-2 border-t border-[#D2DDD6] bg-white p-3">
        <TactileButton
          variant={
            isListening || isProcessing
              ? "danger"
              : isLocked
              ? "ghost"
              : "primary"
          }
          size="lg"
          onClick={handleToggleMic}
          disabled={isLocked || (isSending && !isProcessing)}
          aria-label={
            isProcessing
              ? "Stop processing"
              : isListening
              ? "Stop listening"
              : "Tap to talk"
          }
          className={`w-full justify-between px-4 ${
            isLocked ? "bg-[#EBF2EE] text-[#64748B]" : ""
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {isListening || isProcessing ? (
              <MicrophoneSlash size={17} weight="fill" aria-hidden="true" />
            ) : (
              <Microphone size={17} weight="regular" aria-hidden="true" />
            )}
            <span className="text-[12.5px] font-semibold uppercase tracking-[0.04em]">
              {isProcessing
                ? "Stop waiting (cancel)"
                : isListening
                ? isUserSpeaking
                  ? "Listening — pause to send"
                  : "Tap to stop listening"
                : isLocked
                ? "Session paused — Call 112"
                : language === "hi-IN"
                ? "बोलने के लिए टैप करें (Tap to talk)"
                : "Tap to Talk"}
            </span>
          </span>
          <VoiceWaveform
            mode={waveformMode}
            bars={9}
            barClassName={isLocked ? "bg-[#94A3B8]" : "bg-white/90"}
          />
        </TactileButton>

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
                ? "Session halted after emergency alert. Start a new call."
                : language === "hi-IN"
                ? "हिन्दी या English में अपने लक्षण लिखें..."
                : "Or type your symptoms or reply here..."
            }
            className="field-input flex-1 disabled:bg-[#EBF2EE] disabled:text-[#64748B]"
            disabled={isBusy || isLocked}
            aria-label="Type your message to Aanya"
          />

          <TactileButton
            type="submit"
            variant="dark"
            size="md"
            loading={isSending}
            loadingLabel="Sending"
            disabled={isBusy || isLocked || !inputText.trim()}
            aria-label="Send message"
            className="px-4"
          >
            <PaperPlaneRight size={14} weight="fill" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </TactileButton>
        </form>

        <p className="text-[11px] text-[#64748B]">
          Tap the mic once for a continuous conversation — pause ~1s after speaking, and Aanya replies and listens again automatically.
        </p>
      </div>
    </div>
  );
}

/** Floating drawer wrapper kept compatible for optional embedding */
export function AITriageDrawer() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <AnimatePresence>
      {!isOpen ? (
        <TactileButton
          key="fab"
          variant="primary"
          size="lg"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-5 right-5 z-50"
          aria-label="Talk to Aanya Receptionist"
        >
          <Microphone size={17} weight="fill" />
          <span>Talk to Aanya</span>
        </TactileButton>
      ) : (
        <div
          key="drawer"
          className="fixed inset-0 z-50 flex items-end justify-end pb-[env(safe-area-inset-bottom)] md:items-center md:justify-center"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#0F172A]/45"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ duration: 0.22, ease: SWISS_EASE }}
            className="relative h-[88vh] w-full max-w-lg overflow-hidden border border-[#D2DDD6] bg-white md:h-[82vh]"
          >
            <AnayaReceptionistPanel compact onClose={() => setIsOpen(false)} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
