"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowsClockwise,
  Broadcast,
  CalendarCheck,
  CheckCircle,
  Clock,
  FileText,
  Phone,
  PhoneCall,
  PhoneDisconnect,
  ShieldCheck,
  ShieldWarning,
  Snowflake,
  SortAscending,
  Stethoscope,
  Warning,
  WifiSlash,
  X,
} from "@phosphor-icons/react";
import { TopCommandHeader } from "@/components/navigation/NavigationShell";
import {
  AnimatedNumber,
  ClinicalLoader,
  GsapStaggerGroup,
  LivePulseSquare,
  MotionTabs,
  PageTransition,
  SWISS_EASE,
  TactileButton,
} from "@/components/motion/MotionPrimitives";
import {
  acknowledgeAlert,
  cancelBooking,
  eventsUrl,
  fetchDashboard,
  fetchSlots,
  rescheduleBooking,
  resolveCallback,
  type ActiveCallRecord,
  type Advisory,
  type Booking,
  type CallLog,
  type ClinicSlot,
  type DashboardData,
  type Doctor,
} from "@/services/triageService";

type SseStatus = "connecting" | "live" | "polling";
type OutcomeFilter =
  | "ALL"
  | "EMERGENCY"
  | "BOOKED"
  | "RESCHEDULED"
  | "CANCELLED"
  | "DROPPED"
  | "IN_PROGRESS"
  | "INFO";
type SortOrder = "NEWEST" | "OLDEST" | "PRIORITY";

const OUTCOME_PRIORITY: Record<string, number> = {
  EMERGENCY: 0,
  IN_PROGRESS: 1,
  DROPPED: 2,
  BOOKED: 3,
  RESCHEDULED: 4,
  CANCELLED: 5,
  INFO: 6,
};

interface EventEnvelope<T> {
  type: string;
  timestamp?: string;
  payload: T;
}

interface CallTableRow {
  id: string;
  callId?: string;
  bookingId?: string | null;
  timestamp: string;
  language?: string;
  patientName: string;
  age?: number | null;
  phone: string;
  doctorId?: string;
  doctorName: string;
  department: string;
  bookedSlot: string;
  outcome: "EMERGENCY" | "BOOKED" | "DROPPED" | "IN_PROGRESS" | "INFO" | string;
  summary: string;
  symptoms: string;
  translatedSymptoms?: string;
  doctorBrief?: string;
  redFlagTriggered: boolean;
  redFlagReason?: string;
  acknowledged: boolean;
}

const ENDED_CALL_STATUSES = new Set([
  "ENDED",
  "COMPLETED",
  "DISCONNECTED",
  "CLOSED",
  "CANCELLED",
]);

function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatISTDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || "";

  const day = pick("day");
  const month = pick("month");
  const hour = pick("hour");
  const minute = pick("minute");
  const dayPeriod = pick("dayPeriod").toUpperCase();
  return `${day} ${month}, ${hour}:${minute}${dayPeriod ? ` ${dayPeriod}` : ""}`;
}

function formatISTClock(date = new Date()): string {
  return date.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function maskPhone(phone?: string): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "—";
  const normalized = digits.length > 10 ? digits.slice(-10) : digits;
  if (normalized.length >= 7) {
    return `${normalized.slice(0, 5)}···${normalized.slice(-2)}`;
  }
  if (normalized.length >= 4) {
    return `${normalized.slice(0, 2)}···${normalized.slice(-2)}`;
  }
  return `${normalized.slice(0, 1)}***`;
}

function getLanguageBadge(lang?: string): { label: string; className: string } {
  const lower = (lang || "").toLowerCase();
  if (lower.startsWith("hi")) {
    return {
      label: "हिन्दी",
      className: "border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]",
    };
  }
  if (lower.startsWith("en")) {
    return {
      label: "EN",
      className: "border-[#15803D]/35 bg-[#ECFDF5] text-[#15803D]",
    };
  }
  return {
    label: "AUTO",
    className: "border-[#D2DDD6] bg-[#F4F7F5] text-[#475569]",
  };
}

function getOutcomeBadgeClass(outcome: string): string {
  switch (outcome.toUpperCase()) {
    case "EMERGENCY":
      return "border-[#B91C1C] bg-[#B91C1C] text-white";
    case "BOOKED":
      return "border-[#15803D]/35 bg-[#F0FDF4] text-[#15803D]";
    case "RESCHEDULED":
      return "border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]";
    case "CANCELLED":
      return "border-[#64748B]/40 bg-[#F1F5F9] text-[#475569] line-through";
    case "DROPPED":
      return "border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]";
    case "IN_PROGRESS":
      return "border-[#15803D]/40 bg-[#ECFDF5] text-[#15803D]";
    default:
      return "border-[#D2DDD6] bg-[#EBF2EE] text-[#475569]";
  }
}

function getAdvisoryStyle(severity: string): string {
  switch (severity) {
    case "critical":
      return "border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2]/60 text-[#7F1D1D]";
    case "warning":
      return "border-l-[3px] border-l-[#D97706] bg-[#FFFBEB]/70 text-[#78350F]";
    default:
      return "border-l-[3px] border-l-[#15803D] bg-[#F8FBF9] text-[#0F172A]";
  }
}

function upsertById<T>(list: T[], item: T, getId: (entry: T) => string): T[] {
  const id = getId(item);
  const idx = list.findIndex((existing) => getId(existing) === id);
  if (idx === -1) return [item, ...list];
  const next = [...list];
  next[idx] = { ...next[idx], ...item };
  return next;
}

function parseEnvelope<T>(raw: string): EventEnvelope<T> | null {
  try {
    return JSON.parse(raw) as EventEnvelope<T>;
  } catch {
    return null;
  }
}

export default function ClerkQueue() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [escalations, setEscalations] = useState<CallLog[]>([]);
  const [callbackAlerts, setCallbackAlerts] = useState<CallLog[]>([]);
  const [activeCalls, setActiveCalls] = useState<ActiveCallRecord[]>([]);
  const [callLogs, setCallLogs] = useState<CallLog[]>([]);
  const [advisories, setAdvisories] = useState<Advisory[]>([]);
  const [slots, setSlots] = useState<ClinicSlot[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("ALL");
  const [selectedOutcome, setSelectedOutcome] = useState<OutcomeFilter>("ALL");
  const [sortBy, setSortBy] = useState<SortOrder>("NEWEST");
  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(null);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [resolvingCallId, setResolvingCallId] = useState<string | null>(null);
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);
  const [reschedulingBookingId, setReschedulingBookingId] = useState<string | null>(null);
  const [selectedRescheduleSlotId, setSelectedRescheduleSlotId] = useState<string>("");
  const [showReschedulePicker, setShowReschedulePicker] = useState<boolean>(false);
  const [sseStatus, setSseStatus] = useState<SseStatus>("connecting");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [istClock, setIstClock] = useState<string>(() => formatISTClock());

  const retryDelayRef = useRef<number>(3000);

  // Subtle ticking IST clock in header
  useEffect(() => {
    const id = window.setInterval(() => setIstClock(formatISTClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const applyDashboardSnapshot = useCallback((dash: DashboardData) => {
    setDoctors(dash.doctors || []);
    setBookings(dash.bookings || []);
    setEscalations(dash.escalations || []);
    setCallbackAlerts(dash.callbackAlerts || []);
    setActiveCalls(dash.activeCalls || []);
    setCallLogs(dash.callLogs || []);
    setAdvisories((dash.advisories || []).filter((a) => a.active !== false));
    setLastUpdated(formatISTClock());
  }, []);

  const refreshTodaySlots = useCallback(async () => {
    try {
      const todaySlots = await fetchSlots({ date: getTodayIST() });
      setSlots(todaySlots || []);
    } catch {
      // Non-fatal during background SSE sync
    }
  }, []);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      if (!silent) setError(null);

      try {
        const [dash, todaySlots] = await Promise.all([
          fetchDashboard(),
          fetchSlots({ date: getTodayIST() }),
        ]);
        applyDashboardSnapshot(dash);
        setSlots(todaySlots || []);
        setError(null);
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : "Could not load clinic dashboard right now. Please try refreshing.";
        setError(message);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [applyDashboardSnapshot]
  );

  // Initial load
  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  // SSE stream with automatic reconnect
  useEffect(() => {
    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      const delay = retryDelayRef.current;
      retryDelayRef.current = Math.min(delay * 2, 10000);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed) return;
      setSseStatus("connecting");
      source = new EventSource(eventsUrl("/api/events"));

      source.onopen = () => {
        if (disposed) return;
        retryDelayRef.current = 3000;
        setSseStatus("live");
      };

      source.onerror = () => {
        if (disposed) return;
        source?.close();
        source = null;
        setSseStatus("polling");
        scheduleReconnect();
      };

      source.addEventListener("snapshot", (evt) => {
        const parsed = parseEnvelope<DashboardData>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        applyDashboardSnapshot(parsed.payload);
        setIsLoading(false);
      });

      source.addEventListener("call:updated", (evt) => {
        const parsed = parseEnvelope<ActiveCallRecord>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const call = parsed.payload;
        setActiveCalls((prev) =>
          ENDED_CALL_STATUSES.has((call.status || "").toUpperCase())
            ? prev.filter((c) => c.callId !== call.callId)
            : upsertById(prev, call, (c) => c.callId)
        );
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("call:logged", (evt) => {
        const parsed = parseEnvelope<CallLog>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const entry = parsed.payload;
        setCallLogs((prev) => upsertById(prev, entry, (c) => c.callId));
        setActiveCalls((prev) => prev.filter((c) => c.callId !== entry.callId));
        if (entry.isEmergency) {
          setEscalations((prev) => upsertById(prev, entry, (c) => c.callId));
        }
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("escalation:created", (evt) => {
        const parsed = parseEnvelope<CallLog>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const entry = parsed.payload;
        setEscalations((prev) => upsertById(prev, entry, (c) => c.callId));
        setCallLogs((prev) => upsertById(prev, entry, (c) => c.callId));
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("alert:acknowledged", (evt) => {
        const parsed = parseEnvelope<CallLog>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const updated = parsed.payload;
        setEscalations((prev) => upsertById(prev, updated, (c) => c.callId));
        setCallLogs((prev) => upsertById(prev, updated, (c) => c.callId));
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("call:disconnected", (evt) => {
        const parsed = parseEnvelope<CallLog>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const entry = parsed.payload;
        setActiveCalls((prev) => prev.filter((c) => c.callId !== entry.callId));
        setCallLogs((prev) => upsertById(prev, entry, (c) => c.callId));
        if (entry.callbackNeeded) {
          setCallbackAlerts((prev) => upsertById(prev, entry, (c) => c.callId));
        }
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("call:callback_resolved", (evt) => {
        const parsed = parseEnvelope<CallLog>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const updated = parsed.payload;
        setCallbackAlerts((prev) =>
          prev.filter((c) => c.callId !== updated.callId)
        );
        setCallLogs((prev) => upsertById(prev, updated, (c) => c.callId));
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("booking:created", (evt) => {
        const parsed = parseEnvelope<Booking>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload || disposed) return;
        const created = parsed.payload;
        setBookings((prev) => upsertById(prev, created, (b) => b.bookingId));
        setSlots((prev) =>
          prev.map((slot) =>
            slot.doctorId === created.doctorId &&
            slot.date === created.date &&
            slot.slotTime === created.slotTime
              ? { ...slot, status: "BOOKED", bookingId: created.bookingId }
              : slot
          )
        );
        void refreshTodaySlots();
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("booking:cancelled", (evt) => {
        const parsed = parseEnvelope<{ booking: Booking; releasedSlotId: string }>(
          (evt as MessageEvent<string>).data
        );
        if (!parsed?.payload?.booking || disposed) return;
        const cancelled = parsed.payload.booking;
        setBookings((prev) => upsertById(prev, cancelled, (b) => b.bookingId));
        setSlots((prev) =>
          prev.map((slot) =>
            slot.slotId === parsed.payload.releasedSlotId ||
            slot.bookingId === cancelled.bookingId
              ? { ...slot, status: "AVAILABLE", bookingId: undefined }
              : slot
          )
        );
        void refreshTodaySlots();
        setLastUpdated(formatISTClock());
      });

      source.addEventListener("booking:rescheduled", (evt) => {
        const parsed = parseEnvelope<{
          booking: Booking;
          oldSlotId: string;
          newSlotId: string;
        }>((evt as MessageEvent<string>).data);
        if (!parsed?.payload?.booking || disposed) return;
        const updated = parsed.payload.booking;
        setBookings((prev) => upsertById(prev, updated, (b) => b.bookingId));
        setSlots((prev) =>
          prev.map((slot) => {
            if (slot.slotId === parsed.payload.oldSlotId) {
              return { ...slot, status: "AVAILABLE", bookingId: undefined };
            }
            if (slot.slotId === parsed.payload.newSlotId) {
              return { ...slot, status: "BOOKED", bookingId: updated.bookingId };
            }
            return slot;
          })
        );
        void refreshTodaySlots();
        setLastUpdated(formatISTClock());
      });
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      source?.close();
    };
  }, [applyDashboardSnapshot, refreshTodaySlots]);

  // 2-second polling fallback whenever SSE is not live
  useEffect(() => {
    if (sseStatus === "live") return;
    const timer = window.setInterval(() => {
      void loadDashboard(true);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [sseStatus, loadDashboard]);

  // Close Pre-visit brief modal on Escape
  useEffect(() => {
    if (!selectedBriefId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedBriefId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedBriefId]);

  const handleAcknowledge = useCallback(async (callId: string) => {
    setAcknowledgingId(callId);
    setError(null);
    try {
      const res = await acknowledgeAlert(callId);
      const updatedAlert = res.alert as CallLog | undefined;
      if (updatedAlert) {
        setEscalations((prev) =>
          upsertById(prev, updatedAlert, (c) => c.callId)
        );
        setCallLogs((prev) => upsertById(prev, updatedAlert, (c) => c.callId));
      } else {
        setEscalations((prev) =>
          prev.map((e) =>
            e.callId === callId
              ? {
                  ...e,
                  acknowledged: true,
                  acknowledgedAt: new Date().toISOString(),
                }
              : e
          )
        );
      }
      setLastUpdated(formatISTClock());
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not acknowledge alert."
      );
    } finally {
      setAcknowledgingId(null);
    }
  }, []);

  const handleResolveCallback = useCallback(async (callId: string) => {
    setResolvingCallId(callId);
    setError(null);
    try {
      await resolveCallback(callId);
      setCallbackAlerts((prev) => prev.filter((c) => c.callId !== callId));
      setLastUpdated(formatISTClock());
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not resolve callback alert."
      );
    } finally {
      setResolvingCallId(null);
    }
  }, []);

  const handleCancelBooking = useCallback(
    async (bookingId: string) => {
      setCancellingBookingId(bookingId);
      setError(null);
      try {
        const res = await cancelBooking(bookingId, "Cancelled by staff");
        if (res.booking) {
          setBookings((prev) => upsertById(prev, res.booking!, (b) => b.bookingId));
          setSlots((prev) =>
            prev.map((slot) =>
              slot.slotId === res.releasedSlotId || slot.bookingId === bookingId
                ? { ...slot, status: "AVAILABLE", bookingId: undefined }
                : slot
            )
          );
        }
        setShowReschedulePicker(false);
        void refreshTodaySlots();
        setLastUpdated(formatISTClock());
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "Could not cancel booking."
        );
      } finally {
        setCancellingBookingId(null);
      }
    },
    [refreshTodaySlots]
  );

  const handleRescheduleBooking = useCallback(
    async (bookingId: string, newSlotId: string) => {
      if (!newSlotId) return;
      setReschedulingBookingId(bookingId);
      setError(null);
      try {
        const res = await rescheduleBooking(bookingId, {
          newSlotId,
          reason: "Rescheduled by staff",
        });
        if (res.booking) {
          setBookings((prev) => upsertById(prev, res.booking!, (b) => b.bookingId));
          setSlots((prev) =>
            prev.map((slot) => {
              if (slot.slotId === res.oldSlotId) {
                return { ...slot, status: "AVAILABLE", bookingId: undefined };
              }
              if (slot.slotId === res.newSlotId) {
                return { ...slot, status: "BOOKED", bookingId };
              }
              return slot;
            })
          );
        }
        setShowReschedulePicker(false);
        setSelectedRescheduleSlotId("");
        void refreshTodaySlots();
        setLastUpdated(formatISTClock());
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "Could not reschedule booking."
        );
      } finally {
        setReschedulingBookingId(null);
      }
    },
    [refreshTodaySlots]
  );

  const todayIST = getTodayIST();
  const todaysBookingsCount = useMemo(
    () =>
      bookings.filter(
        (b) => b.date === todayIST && (b.status || "CONFIRMED").toUpperCase() !== "CANCELLED"
      ).length,
    [bookings, todayIST]
  );

  const unacknowledgedAlerts = useMemo(
    () =>
      escalations.filter(
        (esc) => !esc.acknowledged && esc.escalationStatus !== "ACKNOWLEDGED"
      ),
    [escalations]
  );

  const acknowledgedAlerts = useMemo(
    () =>
      escalations.filter(
        (esc) =>
          Boolean(esc.acknowledged) || esc.escalationStatus === "ACKNOWLEDGED"
      ),
    [escalations]
  );

  const callTableRows = useMemo<CallTableRow[]>(() => {
    const bookingsById = new Map(bookings.map((b) => [b.bookingId, b]));
    const logsById = new Map<string, CallLog>();

    for (const log of callLogs) {
      logsById.set(log.callId, log);
    }
    for (const esc of escalations) {
      const existing = logsById.get(esc.callId);
      logsById.set(esc.callId, existing ? { ...existing, ...esc } : esc);
    }

    const matchedBookingIds = new Set<string>();
    const rows: CallTableRow[] = [];

    for (const log of logsById.values()) {
      const linkedBooking = log.bookingId
        ? bookingsById.get(log.bookingId)
        : undefined;
      if (linkedBooking) matchedBookingIds.add(linkedBooking.bookingId);

      const isEmergency = Boolean(log.isEmergency || log.redFlagTriggered);
      const linkedStatus = (linkedBooking?.status || "").toUpperCase();
      const outcome = (
        isEmergency
          ? "EMERGENCY"
          : linkedStatus === "CANCELLED"
          ? "CANCELLED"
          : linkedBooking?.rescheduledAt
          ? "RESCHEDULED"
          : log.outcome ||
            (linkedBooking
              ? "BOOKED"
              : log.callbackNeeded || log.disconnectStatus
              ? "DROPPED"
              : "INFO")
      ).toUpperCase();

      rows.push({
        id: log.callId,
        callId: log.callId,
        bookingId: linkedBooking?.bookingId || log.bookingId || null,
        timestamp:
          log.updatedAt || log.createdAt || linkedBooking?.createdAt || "",
        language: log.language,
        patientName: log.callerName || linkedBooking?.patientName || "Caller",
        age: log.callerAge ?? linkedBooking?.age ?? null,
        phone: log.phone || linkedBooking?.phone || "",
        doctorId: linkedBooking?.doctorId,
        doctorName: linkedBooking?.doctorName || "—",
        department:
          linkedBooking?.specialty ||
          log.department ||
          (isEmergency ? "Emergency (112)" : "—"),
        bookedSlot: linkedBooking
          ? `${linkedBooking.date} · ${linkedBooking.displayTime}`
          : "Not booked",
        outcome,
        summary:
          log.summary ||
          log.escalationReason ||
          log.symptoms ||
          linkedBooking?.symptoms ||
          "—",
        symptoms: log.symptoms || linkedBooking?.symptoms || "Not recorded",
        translatedSymptoms: log.translatedSymptoms,
        doctorBrief: log.doctorBrief || linkedBooking?.doctorBrief,
        redFlagTriggered: isEmergency,
        redFlagReason: log.redFlagCategory || log.escalationReason,
        acknowledged:
          Boolean(log.acknowledged) || log.escalationStatus === "ACKNOWLEDGED",
      });
    }

    for (const b of bookings) {
      if (matchedBookingIds.has(b.bookingId)) continue;
      rows.push({
        id: `booking-${b.bookingId}`,
        bookingId: b.bookingId,
        timestamp: b.createdAt,
        patientName: b.patientName || "Patient",
        age: b.age,
        phone: b.phone || "",
        doctorId: b.doctorId,
        doctorName: b.doctorName,
        department: b.specialty,
        bookedSlot: `${b.date} · ${b.displayTime}`,
        outcome:
          (b.status || "").toUpperCase() === "CANCELLED"
            ? "CANCELLED"
            : b.rescheduledAt
            ? "RESCHEDULED"
            : "BOOKED",
        summary: b.symptoms || `Booked with ${b.doctorName}`,
        symptoms: b.symptoms || "Not recorded",
        doctorBrief: b.doctorBrief,
        redFlagTriggered: false,
        acknowledged: true,
      });
    }

    return rows.sort((a, b) => {
      const tA = new Date(a.timestamp).getTime() || 0;
      const tB = new Date(b.timestamp).getTime() || 0;
      return tB - tA;
    });
  }, [bookings, callLogs, escalations]);

  const doctorFilteredRows = useMemo(
    () =>
      selectedDoctorId === "ALL"
        ? callTableRows
        : callTableRows.filter(
            (row) => row.doctorId === selectedDoctorId || row.redFlagTriggered
          ),
    [callTableRows, selectedDoctorId]
  );

  const outcomeCounts = useMemo(() => {
    const counts: Record<OutcomeFilter, number> = {
      ALL: doctorFilteredRows.length,
      EMERGENCY: 0,
      BOOKED: 0,
      RESCHEDULED: 0,
      CANCELLED: 0,
      DROPPED: 0,
      IN_PROGRESS: 0,
      INFO: 0,
    };
    for (const row of doctorFilteredRows) {
      const key = row.outcome.toUpperCase() as OutcomeFilter;
      if (key in counts && key !== "ALL") {
        counts[key] += 1;
      } else {
        counts.INFO += 1;
      }
    }
    return counts;
  }, [doctorFilteredRows]);

  const filteredRows = useMemo(() => {
    const base =
      selectedOutcome === "ALL"
        ? doctorFilteredRows
        : doctorFilteredRows.filter((row) => {
            const normalized = row.outcome.toUpperCase();
            if (selectedOutcome === "INFO") {
              return (
                normalized === "INFO" ||
                !(normalized in OUTCOME_PRIORITY)
              );
            }
            return normalized === selectedOutcome;
          });

    return [...base].sort((a, b) => {
      const tA = new Date(a.timestamp).getTime() || 0;
      const tB = new Date(b.timestamp).getTime() || 0;
      if (sortBy === "OLDEST") return tA - tB;
      if (sortBy === "PRIORITY") {
        const pA = OUTCOME_PRIORITY[a.outcome.toUpperCase()] ?? 9;
        const pB = OUTCOME_PRIORITY[b.outcome.toUpperCase()] ?? 9;
        if (pA !== pB) return pA - pB;
        return tB - tA;
      }
      return tB - tA;
    });
  }, [doctorFilteredRows, selectedOutcome, sortBy]);

  const outcomeTabOptions = useMemo(
    () => [
      {
        value: "ALL" as OutcomeFilter,
        label: "All",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.ALL}
          </span>
        ),
      },
      {
        value: "EMERGENCY" as OutcomeFilter,
        label: "Emergency",
        badge: (
          <span
            className={`clinic-mono text-[10px] ${
              selectedOutcome !== "EMERGENCY" && outcomeCounts.EMERGENCY > 0
                ? "font-semibold text-[#B91C1C]"
                : "opacity-75"
            }`}
          >
            {outcomeCounts.EMERGENCY}
          </span>
        ),
      },
      {
        value: "BOOKED" as OutcomeFilter,
        label: "Booked",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.BOOKED}
          </span>
        ),
      },
      {
        value: "RESCHEDULED" as OutcomeFilter,
        label: "Rescheduled",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.RESCHEDULED}
          </span>
        ),
      },
      {
        value: "CANCELLED" as OutcomeFilter,
        label: "Cancelled",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.CANCELLED}
          </span>
        ),
      },
      {
        value: "DROPPED" as OutcomeFilter,
        label: "Dropped",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.DROPPED}
          </span>
        ),
      },
      {
        value: "IN_PROGRESS" as OutcomeFilter,
        label: "In Progress",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.IN_PROGRESS}
          </span>
        ),
      },
      {
        value: "INFO" as OutcomeFilter,
        label: "Info",
        badge: (
          <span className="clinic-mono text-[10px] opacity-75">
            {outcomeCounts.INFO}
          </span>
        ),
      },
    ],
    [outcomeCounts, selectedOutcome]
  );

  const hasActiveFilters =
    selectedDoctorId !== "ALL" ||
    selectedOutcome !== "ALL" ||
    sortBy !== "NEWEST";

  const filteredSlots = useMemo(
    () =>
      selectedDoctorId === "ALL"
        ? slots
        : slots.filter((s) => s.doctorId === selectedDoctorId),
    [slots, selectedDoctorId]
  );

  const selectedBrief = useMemo(
    () => callTableRows.find((r) => r.id === selectedBriefId) || null,
    [callTableRows, selectedBriefId]
  );

  const doctorTabOptions = useMemo(
    () => [
      { value: "ALL", label: `All Doctors (${doctors.length})` },
      ...doctors.map((doc) => ({
        value: doc.doctorId,
        label: doc.name,
        badge: (
          <span className="clinic-mono hidden text-[10px] opacity-75 sm:inline">
            {doc.specialty.split(" ")[0].toUpperCase()}
          </span>
        ),
      })),
    ],
    [doctors]
  );

  return (
    <div className="min-h-dvh bg-[#F4F7F5] pb-[env(safe-area-inset-bottom)] text-[#0F172A]">
      {/* Unified 52px Top Command Header */}
      <TopCommandHeader
        subtitle="Staff Operations"
        rightSlot={
          <>
            <span className="clinic-mono hidden text-[11px] font-medium text-[#475569] lg:inline">
              {istClock} IST
            </span>

            <span
              className={`clinic-badge ${
                sseStatus === "live"
                  ? "border-[#15803D]/35 bg-[#F0FDF4] text-[#15803D]"
                  : "border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]"
              }`}
              title={
                sseStatus === "live"
                  ? "Receiving live clinic updates"
                  : "Automatically refreshing clinic updates"
              }
            >
              {sseStatus === "live" ? (
                <>
                  <LivePulseSquare
                    colorClass="bg-[#15803D]"
                    active
                    className="h-1.5 w-1.5"
                  />
                  <Broadcast size={12} weight="bold" aria-hidden="true" />
                  <span className="hidden sm:inline">Live</span>
                </>
              ) : (
                <>
                  <WifiSlash size={12} weight="bold" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {sseStatus === "connecting" ? "Connecting" : "Auto-refresh"}
                  </span>
                </>
              )}
            </span>

            <TactileButton
              variant="primary"
              size="sm"
              loading={isRefreshing}
              loadingLabel="Syncing"
              onClick={() => void loadDashboard(true)}
            >
              <ArrowsClockwise size={13} weight="bold" aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </TactileButton>
          </>
        }
      />

      <PageTransition>
        <main className="mx-auto max-w-[1400px] space-y-5 px-4 py-5 sm:px-6">
          {/* Error Banner */}
          <AnimatePresence>
            {error && (
              <motion.div
                key="dash-error"
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="flex items-center justify-between border border-[#B91C1C]/40 border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2] px-4 py-2.5 text-[12.5px] font-medium text-[#B91C1C]"
              >
                <span className="flex items-center gap-2">
                  <Warning size={15} weight="fill" aria-hidden="true" />
                  {error}
                </span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="ml-3 p-1 hover:bg-[#FEE2E2]"
                  aria-label="Dismiss error"
                >
                  <X size={14} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Flush 3-Column KPI Metric Strip */}
          <GsapStaggerGroup
            className="grid grid-cols-1 border border-[#D2DDD6] bg-white sm:grid-cols-3"
          >
            {/* Col 1: Active Calls */}
            <div
              data-stagger-item
              className="flex items-start justify-between border-b border-[#D2DDD6] p-4 sm:border-b-0 sm:border-r"
            >
              <div>
                <p className="clinic-section-kicker text-[#15803D]">
                  Active Call Status
                </p>
                <p className="clinic-mono mt-1.5 flex items-center gap-2 text-[22px] font-semibold leading-none text-[#0F172A]">
                  {activeCalls.length > 0 ? (
                    <>
                      <LivePulseSquare colorClass="bg-[#15803D]" active />
                      <AnimatedNumber value={activeCalls.length} pad={2} />
                      <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#15803D]">
                        Live
                      </span>
                    </>
                  ) : (
                    <span>STANDBY</span>
                  )}
                </p>
                <p className="mt-1.5 max-w-[240px] truncate text-[11.5px] text-[#64748B]">
                  {activeCalls.length > 0
                    ? `${activeCalls[0].callerName || "Caller"} · ${
                        activeCalls[0].stage || activeCalls[0].status
                      }`
                    : "No active calls right now"}
                </p>
              </div>
              <div
                className={`grid h-9 w-9 shrink-0 place-items-center border ${
                  activeCalls.length > 0
                    ? "border-[#15803D] bg-[#15803D] text-white"
                    : "border-[#D2DDD6] bg-[#F4F7F5] text-[#15803D]"
                }`}
              >
                <PhoneCall size={17} weight="regular" aria-hidden="true" />
              </div>
            </div>

            {/* Col 2: Today's Bookings */}
            <div
              data-stagger-item
              className="flex items-start justify-between border-b border-[#D2DDD6] p-4 sm:border-b-0 sm:border-r"
            >
              <div>
                <p className="clinic-section-kicker text-[#15803D]">
                  Today&apos;s Bookings (IST)
                </p>
                <p className="clinic-mono mt-1.5 text-[22px] font-semibold leading-none text-[#0F172A]">
                  <AnimatedNumber value={todaysBookingsCount} pad={2} />
                </p>
                <p className="mt-1.5 text-[11.5px] text-[#64748B]">
                  {bookings.length} total recorded · {doctors.length} doctors
                </p>
              </div>
              <div className="grid h-9 w-9 shrink-0 place-items-center border border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]">
                <CalendarCheck size={17} weight="regular" aria-hidden="true" />
              </div>
            </div>

            {/* Col 3: Unacknowledged Alerts */}
            <div
              data-stagger-item
              className={`flex items-start justify-between p-4 ${
                unacknowledgedAlerts.length > 0
                  ? "border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2]/70"
                  : ""
              }`}
            >
              <div>
                <p
                  className={`clinic-section-kicker ${
                    unacknowledgedAlerts.length > 0
                      ? "text-[#B91C1C]"
                      : "text-[#15803D]"
                  }`}
                >
                  Unacknowledged Alerts
                </p>
                <p
                  className={`clinic-mono mt-1.5 text-[22px] font-semibold leading-none ${
                    unacknowledgedAlerts.length > 0
                      ? "text-[#B91C1C]"
                      : "text-[#0F172A]"
                  }`}
                >
                  <AnimatedNumber value={unacknowledgedAlerts.length} pad={2} />
                </p>
                <p className="mt-1.5 text-[11.5px] text-[#64748B]">
                  {acknowledgedAlerts.length} acknowledged today
                  {lastUpdated ? ` · Sync ${lastUpdated}` : ""}
                </p>
              </div>
              <div
                className={`grid h-9 w-9 shrink-0 place-items-center border ${
                  unacknowledgedAlerts.length > 0
                    ? "border-[#B91C1C] bg-[#B91C1C] text-white"
                    : "border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]"
                }`}
              >
                {unacknowledgedAlerts.length > 0 ? (
                  <ShieldWarning size={17} weight="fill" aria-hidden="true" />
                ) : (
                  <ShieldCheck size={17} weight="regular" aria-hidden="true" />
                )}
              </div>
            </div>
          </GsapStaggerGroup>

          {/* Priority Emergency Escalation Cards */}
          <AnimatePresence>
            {unacknowledgedAlerts.map((esc) => {
              const langBadge = getLanguageBadge(esc.language);
              const isAcking = acknowledgingId === esc.callId;
              return (
                <motion.div
                  key={esc.callId}
                  role="alert"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.24, ease: SWISS_EASE }}
                  className="border border-[#B91C1C]/45 border-l-[4px] border-l-[#B91C1C] bg-[#FEF2F2] px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ShieldWarning
                          size={15}
                          weight="fill"
                          className="text-[#B91C1C]"
                          aria-hidden="true"
                        />
                        <span className="clinic-badge border-[#B91C1C] bg-[#B91C1C] py-[1px] text-white">
                          Emergency · Unacknowledged
                        </span>
                        <span
                          className={`clinic-badge py-[1px] ${langBadge.className}`}
                        >
                          {langBadge.label}
                        </span>
                        <span className="clinic-mono text-[11px] font-medium text-[#7F1D1D]">
                          {formatISTDateTime(esc.updatedAt || esc.createdAt)}
                        </span>
                      </div>
                      <p className="text-[13.5px] font-semibold text-[#7F1D1D]">
                        {esc.callerName || "Caller"}
                        {esc.callerAge ? ` (${esc.callerAge} yrs)` : ""}
                        <span className="mx-2 text-[#DC2626]/40">|</span>
                        <span className="font-normal">
                          {esc.escalationReason ||
                            esc.symptoms ||
                            "Red-flag triggered"}
                        </span>
                      </p>
                      <div className="clinic-mono flex flex-wrap items-center gap-4 text-[11px] text-[#991B1B]">
                        <span className="inline-flex items-center gap-1">
                          <Phone size={11} weight="fill" aria-hidden="true" />
                          {maskPhone(esc.phone)}
                        </span>
                        <span>ID: {esc.callId}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <TactileButton
                        variant="danger-outline"
                        size="sm"
                        onClick={() => setSelectedBriefId(esc.callId)}
                      >
                        <FileText size={13} aria-hidden="true" />
                        Pre-visit Brief
                      </TactileButton>
                      <TactileButton
                        variant="danger"
                        size="sm"
                        loading={isAcking}
                        loadingLabel="Saving"
                        onClick={() => void handleAcknowledge(esc.callId)}
                      >
                        <CheckCircle size={13} weight="bold" aria-hidden="true" />
                        Acknowledge
                      </TactileButton>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {/* Dropped-call Callback Alerts */}
          <AnimatePresence>
            {callbackAlerts.length > 0 && (
              <motion.section
                key="callback-section"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="border border-[#D97706]/45 border-l-[3px] border-l-[#D97706] bg-[#FFFBEB] p-4"
              >
                <div className="mb-2.5 flex items-center gap-2">
                  <PhoneDisconnect
                    size={15}
                    weight="bold"
                    className="text-[#92400E]"
                    aria-hidden="true"
                  />
                  <h2 className="clinic-section-kicker text-[#92400E]">
                    Callback Needed ({callbackAlerts.length})
                  </h2>
                </div>
                <div className="divide-y divide-[#D97706]/25 border border-[#D97706]/30 bg-white">
                  {callbackAlerts.map((cb) => (
                    <div
                      key={cb.callId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="text-[12px]">
                        <p className="font-semibold text-[#0F172A]">
                          {cb.callerName || "Caller"}{" "}
                          <span className="clinic-mono ml-1 text-[11px] font-normal text-[#475569]">
                            {maskPhone(cb.phone)}
                          </span>
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {cb.disconnectReason ||
                            cb.symptoms ||
                            "Call disconnected"}{" "}
                          ·{" "}
                          <span className="clinic-mono">
                            {formatISTDateTime(cb.updatedAt || cb.createdAt)}
                          </span>
                        </p>
                      </div>
                      <TactileButton
                        variant="ghost"
                        size="xs"
                        loading={resolvingCallId === cb.callId}
                        onClick={() => void handleResolveCallback(cb.callId)}
                        className="border-[#D97706]/50 text-[#92400E] hover:bg-[#FFFBEB]"
                      >
                        Mark Resolved
                      </TactileButton>
                    </div>
                  ))}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {isLoading ? (
            <ClinicalLoader label="Syncing live clinic queue & call logs..." />
          ) : (
            <>
              {/* Filter & Outcome Sort Bar */}
              <section
                aria-label="Filter and sort calls"
                className="border border-[#D2DDD6] bg-white"
              >
                {/* Row 1: Doctor Filter + Sort Order */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D2DDD6] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="clinic-section-kicker">Doctor</span>
                    <MotionTabs
                      layoutId="doctor-filter-tabs"
                      variant="block"
                      size="sm"
                      ariaLabel="Filter records by doctor"
                      value={selectedDoctorId}
                      onChange={setSelectedDoctorId}
                      options={doctorTabOptions}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="clinic-section-kicker inline-flex items-center gap-1">
                      <SortAscending size={13} aria-hidden="true" />
                      Sort
                    </span>
                    <MotionTabs<SortOrder>
                      layoutId="call-sort-tabs"
                      variant="dark"
                      size="sm"
                      ariaLabel="Sort call log order"
                      value={sortBy}
                      onChange={setSortBy}
                      options={[
                        { value: "NEWEST", label: "Newest" },
                        { value: "OLDEST", label: "Oldest" },
                        { value: "PRIORITY", label: "Emergency First" },
                      ]}
                    />
                  </div>
                </div>

                {/* Row 2: Outcome Filter + Live Count */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FBF9] px-4 py-2">
                  <div className="flex flex-wrap items-center gap-2.5 overflow-x-auto">
                    <span className="clinic-section-kicker">Outcome</span>
                    <MotionTabs<OutcomeFilter>
                      layoutId="outcome-filter-tabs"
                      variant="dark"
                      size="sm"
                      ariaLabel="Filter records by outcome"
                      value={selectedOutcome}
                      onChange={setSelectedOutcome}
                      options={outcomeTabOptions}
                    />
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="clinic-mono text-[11px] text-[#64748B]">
                      SHOWING {filteredRows.length} OF {callTableRows.length}
                    </span>
                    {hasActiveFilters && (
                      <TactileButton
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setSelectedDoctorId("ALL");
                          setSelectedOutcome("ALL");
                          setSortBy("NEWEST");
                        }}
                      >
                        Reset
                      </TactileButton>
                    )}
                  </div>
                </div>
              </section>

              {/* Call Log & Bookings Data Table */}
              <section className="clinic-panel">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D2DDD6] bg-[#F8FBF9] px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <PhoneCall
                      size={14}
                      weight="regular"
                      className="text-[#15803D]"
                      aria-hidden="true"
                    />
                    <h2 className="clinic-section-kicker">
                      Call Log &amp; Bookings
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="clinic-mono hidden text-[10.5px] text-[#64748B] sm:inline">
                      IST TIME · PRIVACY PROTECTED
                    </span>
                    {unacknowledgedAlerts.length === 0 && (
                      <span className="clinic-badge border-[#15803D]/35 bg-[#F0FDF4] py-[1px] text-[#15803D]">
                        <CheckCircle size={12} weight="fill" aria-hidden="true" />
                        All clear
                      </span>
                    )}
                  </div>
                </div>

                {filteredRows.length === 0 ? (
                  <div className="space-y-2.5 px-4 py-10 text-center">
                    <p className="text-[12.5px] text-[#64748B]">
                      No calls or bookings match this filter selection.
                    </p>
                    {hasActiveFilters && (
                      <TactileButton
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setSelectedDoctorId("ALL");
                          setSelectedOutcome("ALL");
                          setSortBy("NEWEST");
                        }}
                      >
                        Clear filters
                      </TactileButton>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[12.5px]">
                      <thead>
                        <tr className="border-b border-[#D2DDD6] bg-[#F4F7F5] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#475569]">
                          <th className="px-4 py-2.5 whitespace-nowrap">
                            IST Time
                          </th>
                          <th className="px-3 py-2.5 whitespace-nowrap">Lang</th>
                          <th className="px-3 py-2.5 whitespace-nowrap">
                            Patient
                          </th>
                          <th className="px-3 py-2.5 whitespace-nowrap">
                            Phone
                          </th>
                          <th className="px-3 py-2.5 whitespace-nowrap">
                            Doctor / Dept
                          </th>
                          <th className="px-3 py-2.5 whitespace-nowrap">
                            Outcome
                          </th>
                          <th className="px-3 py-2.5">Summary</th>
                          <th className="px-4 py-2.5 text-right whitespace-nowrap">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D2DDD6]">
                        {filteredRows.map((row) => {
                          const langBadge = getLanguageBadge(row.language);
                          const urgentRow =
                            row.redFlagTriggered && !row.acknowledged;
                          return (
                            <tr
                              key={row.id}
                              className={`transition-colors ${
                                urgentRow
                                  ? "border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2]/60 hover:bg-[#FEF2F2]"
                                  : "hover:bg-[#F4F7F5]"
                              }`}
                            >
                              <td className="clinic-mono px-4 py-2.5 text-[11.5px] text-[#0F172A] whitespace-nowrap">
                                {formatISTDateTime(row.timestamp)}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span
                                  className={`clinic-badge py-[1px] text-[10px] ${langBadge.className}`}
                                >
                                  {langBadge.label}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-[#0F172A] whitespace-nowrap">
                                {row.patientName}
                                {row.age ? (
                                  <span className="clinic-mono ml-1 text-[11px] font-normal text-[#64748B]">
                                    {row.age}y
                                  </span>
                                ) : null}
                              </td>
                              <td className="clinic-mono px-3 py-2.5 text-[11.5px] text-[#475569] whitespace-nowrap">
                                {maskPhone(row.phone)}
                              </td>
                              <td className="px-3 py-2.5">
                                <p className="font-medium text-[#0F172A]">
                                  {row.doctorName}
                                </p>
                                <p className="text-[11px] text-[#64748B]">
                                  {row.department}
                                </p>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span
                                  className={`clinic-badge py-[1px] text-[10px] ${getOutcomeBadgeClass(
                                    row.outcome
                                  )}`}
                                >
                                  {row.outcome.replace(/_/g, " ")}
                                </span>
                              </td>
                              <td className="max-w-[260px] truncate px-3 py-2.5 text-[12px] text-[#475569]">
                                {row.summary}
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <TactileButton
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setSelectedBriefId(row.id)}
                                  className="border-[#15803D]/40 text-[#15803D] hover:bg-[#ECFDF5] hover:border-[#15803D]"
                                >
                                  <FileText size={12} aria-hidden="true" />
                                  Brief
                                </TactileButton>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Bottom 2-Column Split Grid: Slots + Advisories */}
              <div className="grid border border-[#D2DDD6] bg-white lg:grid-cols-[minmax(0,1.55fr)_minmax(290px,0.8fr)]">
                {/* Left: Today's Doctor Slots */}
                <section className="border-b border-[#D2DDD6] p-4 lg:border-b-0 lg:border-r">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Stethoscope
                        size={14}
                        weight="regular"
                        className="text-[#15803D]"
                        aria-hidden="true"
                      />
                      <h2 className="clinic-section-kicker">
                        Today&apos;s Doctor Slots
                      </h2>
                    </div>
                    <span className="clinic-mono text-[10.5px] text-[#64748B]">
                      {filteredSlots.filter((s) => s.status === "AVAILABLE").length}{" "}
                      OPEN / {filteredSlots.length} TOTAL
                    </span>
                  </div>

                  {filteredSlots.length === 0 ? (
                    <p className="border border-[#D2DDD6] bg-[#F4F7F5] px-4 py-8 text-center text-[12px] text-[#64748B]">
                      No clinic slots scheduled for today (Sundays closed).
                    </p>
                  ) : (
                    <div className="grid border-l border-t border-[#D2DDD6] sm:grid-cols-2 lg:grid-cols-3">
                      {filteredSlots.map((slot) => {
                        const isAvailable = slot.status === "AVAILABLE";
                        return (
                          <div
                            key={slot.slotId}
                            className={`flex items-center justify-between gap-2 border-b border-r border-[#D2DDD6] px-3 py-2.5 transition-colors ${
                              isAvailable
                                ? "bg-white hover:bg-[#F0FDF4]/50"
                                : "bg-[#F4F7F5]"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="clinic-mono flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
                                <Clock
                                  size={12}
                                  className="text-[#64748B]"
                                  aria-hidden="true"
                                />
                                {slot.displayTime}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-[#475569]">
                                {slot.doctorName}
                              </p>
                            </div>
                            <span
                              className={`clinic-badge py-[1px] text-[10px] ${
                                isAvailable
                                  ? "border-[#15803D]/35 bg-[#F0FDF4] text-[#15803D]"
                                  : "border-[#D2DDD6] bg-[#E2E8F0]/60 text-[#475569]"
                              }`}
                            >
                              {slot.status}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Right: Winter Care Advisories */}
                <section className="p-4">
                  <div className="mb-3 flex items-center gap-1.5">
                    <Snowflake
                      size={14}
                      weight="regular"
                      className="text-[#15803D]"
                      aria-hidden="true"
                    />
                    <h2 className="clinic-section-kicker">
                      Winter Care Advisories
                    </h2>
                  </div>

                  {advisories.length === 0 ? (
                    <p className="border border-[#D2DDD6] bg-[#F4F7F5] px-3 py-6 text-center text-[12px] text-[#64748B]">
                      No active advisories.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#D2DDD6] border border-[#D2DDD6]">
                      {advisories.map((adv) => (
                        <div
                          key={adv.advisoryId}
                          className={`px-3 py-2.5 ${getAdvisoryStyle(
                            adv.severity
                          )}`}
                        >
                          <span className="clinic-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] opacity-75">
                            {adv.category}
                          </span>
                          <h3 className="mt-0.5 text-[12px] font-semibold">
                            {adv.title}
                          </h3>
                          <p className="mt-0.5 text-[11.5px] leading-[1.45] opacity-85">
                            {adv.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </main>
      </PageTransition>

      {/* Pre-visit Brief Modal */}
      <AnimatePresence>
        {selectedBrief && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            onClick={() => setSelectedBriefId(null)}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-[#0F172A]/45"
              aria-hidden="true"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pre-visit-brief-title"
              initial={{ opacity: 0, y: 12, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.99 }}
              transition={{ duration: 0.2, ease: SWISS_EASE }}
              className="relative z-10 w-full max-w-lg border border-[#0F172A] bg-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[#D2DDD6] bg-[#F4F7F5] px-4 py-3">
                <div>
                  <h2
                    id="pre-visit-brief-title"
                    className="text-[13.5px] font-semibold uppercase tracking-[0.04em] text-[#0F172A]"
                  >
                    Pre-visit Brief
                  </h2>
                  <p className="clinic-mono text-[11px] text-[#64748B]">
                    {formatISTDateTime(selectedBrief.timestamp)}
                    {selectedBrief.bookingId
                      ? ` · REF ${selectedBrief.bookingId}`
                      : selectedBrief.callId
                      ? ` · CALL ${selectedBrief.callId}`
                      : ""}
                  </p>
                </div>
                <TactileButton
                  variant="ghost"
                  size="xs"
                  onClick={() => setSelectedBriefId(null)}
                  aria-label="Close pre-visit brief"
                  className="w-7 px-0"
                >
                  <X size={14} />
                </TactileButton>
              </div>

              <div className="space-y-4 p-4 text-[12.5px]">
                {/* Red-flag Status */}
                <div
                  className={`flex items-center gap-2 border px-3 py-2 text-[11.5px] font-semibold ${
                    selectedBrief.redFlagTriggered
                      ? "border-[#B91C1C]/45 border-l-[3px] border-l-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]"
                      : "border-[#15803D]/35 border-l-[3px] border-l-[#15803D] bg-[#F0FDF4] text-[#15803D]"
                  }`}
                >
                  {selectedBrief.redFlagTriggered ? (
                    <ShieldWarning size={15} weight="fill" aria-hidden="true" />
                  ) : (
                    <ShieldCheck size={15} weight="fill" aria-hidden="true" />
                  )}
                  <span>
                    Safety status:{" "}
                    {selectedBrief.redFlagTriggered
                      ? `Emergency Alert${
                          selectedBrief.redFlagReason
                            ? ` — ${selectedBrief.redFlagReason}`
                            : ""
                        }`
                      : "Clear"}
                  </span>
                </div>

                {/* 2x2 Hairline Metadata Grid */}
                <div className="grid grid-cols-2 border-l border-t border-[#D2DDD6] text-[12px]">
                  <div className="border-b border-r border-[#D2DDD6] p-3">
                    <p className="clinic-section-kicker text-[10px]">Patient</p>
                    <p className="mt-1 font-semibold text-[#0F172A]">
                      {selectedBrief.patientName}
                      {selectedBrief.age ? `, ${selectedBrief.age}` : ""}
                    </p>
                    <p className="clinic-mono mt-0.5 text-[11px] text-[#64748B]">
                      {maskPhone(selectedBrief.phone)}
                    </p>
                  </div>

                  <div className="border-b border-r border-[#D2DDD6] p-3">
                    <p className="clinic-section-kicker text-[10px]">Language</p>
                    <p className="mt-1 font-semibold text-[#0F172A]">
                      {getLanguageBadge(selectedBrief.language).label}
                    </p>
                  </div>

                  <div className="border-b border-r border-[#D2DDD6] p-3">
                    <p className="clinic-section-kicker text-[10px]">
                      Routed Dept
                    </p>
                    <p className="mt-1 font-semibold text-[#0F172A]">
                      {selectedBrief.department}
                    </p>
                    {selectedBrief.doctorName !== "—" && (
                      <p className="text-[11px] text-[#475569]">
                        {selectedBrief.doctorName}
                      </p>
                    )}
                  </div>

                  <div className="border-b border-r border-[#D2DDD6] p-3">
                    <p className="clinic-section-kicker text-[10px]">
                      Booked Slot
                    </p>
                    <p className="clinic-mono mt-1 font-semibold text-[#0F172A]">
                      {selectedBrief.bookedSlot}
                    </p>
                  </div>
                </div>

                {/* Symptoms & Doctor Brief */}
                <div className="divide-y divide-[#D2DDD6] border border-[#D2DDD6] bg-[#F8FBF9]">
                  <div className="p-3">
                    <p className="clinic-section-kicker text-[10px]">
                      Symptoms (Patient&apos;s Words)
                    </p>
                    <p className="mt-1 text-[12.5px] text-[#0F172A]">
                      {selectedBrief.symptoms}
                    </p>
                  </div>

                  {selectedBrief.translatedSymptoms && (
                    <div className="p-3">
                      <p className="clinic-section-kicker text-[10px] text-[#15803D]">
                        Translated English Symptoms
                      </p>
                      <p className="mt-1 text-[12.5px] text-[#0F172A]">
                        {selectedBrief.translatedSymptoms}
                      </p>
                    </div>
                  )}

                  {selectedBrief.doctorBrief && (
                    <div className="p-3">
                      <p className="clinic-section-kicker text-[10px]">
                        Summary Note
                      </p>
                      <p className="mt-1 text-[12px] leading-[1.5] text-[#475569]">
                        {selectedBrief.doctorBrief}
                      </p>
                    </div>
                  )}
                </div>

                {/* Reschedule Picker inside Pre-visit Brief (for active confirmed bookings) */}
                {selectedBrief.bookingId &&
                  selectedBrief.outcome !== "CANCELLED" &&
                  showReschedulePicker && (
                    <div className="space-y-2 border border-[#D2DDD6] bg-[#F8FBF9] p-3">
                      <p className="clinic-section-kicker text-[10px]">
                        Select New Open Slot
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={selectedRescheduleSlotId}
                          onChange={(e) => setSelectedRescheduleSlotId(e.target.value)}
                          className="field-input h-8 flex-1 py-1 text-[12px]"
                          aria-label="Choose new slot"
                        >
                          <option value="">Choose an available slot...</option>
                          {slots
                            .filter((s) => s.status === "AVAILABLE")
                            .map((s) => (
                              <option key={s.slotId} value={s.slotId}>
                                {s.date} · {s.displayTime} — {s.doctorName}
                              </option>
                            ))}
                        </select>
                        <TactileButton
                          variant="primary"
                          size="xs"
                          disabled={!selectedRescheduleSlotId}
                          loading={reschedulingBookingId === selectedBrief.bookingId}
                          onClick={() =>
                            void handleRescheduleBooking(
                              selectedBrief.bookingId!,
                              selectedRescheduleSlotId
                            )
                          }
                        >
                          Confirm Move
                        </TactileButton>
                      </div>
                    </div>
                  )}

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="clinic-badge border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]">
                    Not a diagnosis
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedBrief.bookingId &&
                      selectedBrief.outcome !== "CANCELLED" && (
                        <>
                          <TactileButton
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setShowReschedulePicker((prev) => !prev);
                              setSelectedRescheduleSlotId("");
                            }}
                          >
                            {showReschedulePicker ? "Hide Slots" : "Reschedule"}
                          </TactileButton>
                          <TactileButton
                            variant="danger-outline"
                            size="sm"
                            loading={cancellingBookingId === selectedBrief.bookingId}
                            onClick={() =>
                              void handleCancelBooking(selectedBrief.bookingId!)
                            }
                          >
                            Cancel Visit
                          </TactileButton>
                        </>
                      )}
                    {selectedBrief.redFlagTriggered &&
                      !selectedBrief.acknowledged &&
                      selectedBrief.callId && (
                        <TactileButton
                          variant="danger"
                          size="sm"
                          loading={acknowledgingId === selectedBrief.callId}
                          onClick={() =>
                            void handleAcknowledge(selectedBrief.callId!)
                          }
                        >
                          Acknowledge
                        </TactileButton>
                      )}
                    <TactileButton
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowReschedulePicker(false);
                        setSelectedBriefId(null);
                      }}
                    >
                      Close
                    </TactileButton>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
