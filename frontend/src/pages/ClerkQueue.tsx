"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Phone,
  PhoneCall,
  PhoneOff,
  Radio,
  RefreshCw,
  ShieldAlert,
  Snowflake,
  Stethoscope,
  WifiOff,
  X,
} from "lucide-react";
import {
  acknowledgeAlert,
  eventsUrl,
  fetchDashboard,
  fetchSlots,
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
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function maskPhone(phone?: string): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "—";
  const normalized = digits.length > 10 ? digits.slice(-10) : digits;
  if (normalized.length >= 7) {
    return `${normalized.slice(0, 5)}...${normalized.slice(-2)}`;
  }
  if (normalized.length >= 4) {
    return `${normalized.slice(0, 2)}...${normalized.slice(-2)}`;
  }
  return `${normalized.slice(0, 1)}***`;
}

function getLanguageBadge(lang?: string): { label: string; className: string } {
  const lower = (lang || "").toLowerCase();
  if (lower.startsWith("hi")) {
    return {
      label: "हिन्दी",
      className: "border-orange-200 bg-orange-50 text-orange-800",
    };
  }
  if (lower.startsWith("en")) {
    return {
      label: "EN",
      className: "border-sky-200 bg-sky-50 text-sky-800",
    };
  }
  return {
    label: "Auto",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  };
}

function getOutcomeBadgeClass(outcome: string): string {
  switch (outcome.toUpperCase()) {
    case "EMERGENCY":
      return "bg-red-600 text-white";
    case "BOOKED":
      return "bg-emerald-100 text-emerald-800";
    case "DROPPED":
      return "bg-amber-100 text-amber-900";
    case "IN_PROGRESS":
      return "bg-sky-100 text-sky-800";
    default:
      return "bg-slate-200 text-slate-700";
  }
}

function getAdvisoryStyle(severity: string): string {
  switch (severity) {
    case "critical":
      return "border-red-300 bg-red-50 text-red-950";
    case "warning":
      return "border-amber-300 bg-amber-50 text-amber-950";
    default:
      return "border-sky-200 bg-sky-50 text-sky-950";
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
  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(null);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [resolvingCallId, setResolvingCallId] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<SseStatus>("connecting");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const retryDelayRef = useRef<number>(3000);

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
            : "Could not load dashboard data. Make sure the backend server is running.";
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
              ? { ...e, acknowledged: true, acknowledgedAt: new Date().toISOString() }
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

  const todayIST = getTodayIST();
  const todaysBookingsCount = useMemo(
    () => bookings.filter((b) => b.date === todayIST).length,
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
        (esc) => Boolean(esc.acknowledged) || esc.escalationStatus === "ACKNOWLEDGED"
      ),
    [escalations]
  );

  // Merge callLogs, escalations, and unmatched bookings into a single Call Table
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
      const outcome = (
        log.outcome ||
        (isEmergency
          ? "EMERGENCY"
          : linkedBooking
          ? "BOOKED"
          : log.callbackNeeded || log.disconnectStatus
          ? "DROPPED"
          : "INFO")
      ).toUpperCase();

      rows.push({
        id: log.callId,
        callId: log.callId,
        bookingId: linkedBooking?.bookingId || log.bookingId || null,
        timestamp: log.updatedAt || log.createdAt || linkedBooking?.createdAt || "",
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

    // Include standalone bookings (e.g. from POST /api/demo/book) not yet in callLogs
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
        outcome: "BOOKED",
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

  const filteredRows = useMemo(
    () =>
      selectedDoctorId === "ALL"
        ? callTableRows
        : callTableRows.filter(
            (row) => row.doctorId === selectedDoctorId || row.redFlagTriggered
          ),
    [callTableRows, selectedDoctorId]
  );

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

  return (
    <div className="min-h-dvh bg-slate-50 pb-[env(safe-area-inset-bottom)] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-sky-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
            >
              <ArrowLeft className="h-4 w-4" />
              Caller Desk
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Staff Dashboard — Aanya Winter Care Clinic
                </h1>
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  Demo data
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  Demo staff view
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Delhi OPD • Live Calls, Bookings &amp; Emergency Escalations (IST)
                {lastUpdated ? ` • Updated ${lastUpdated}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold ${
                sseStatus === "live"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
              title={
                sseStatus === "live"
                  ? "Connected to /api/events SSE stream"
                  : "Polling /api/dashboard every 2 seconds"
              }
            >
              {sseStatus === "live" ? (
                <>
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                  Live SSE
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  {sseStatus === "connecting" ? "Connecting..." : "Polling (2s)"}
                </>
              )}
            </span>

            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              disabled={isRefreshing}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-60 transition"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800 flex items-center justify-between"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="ml-3 rounded-lg p-1 text-red-900 hover:bg-red-100"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Top Live Strip */}
        <section
          aria-label="Live clinic status"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
                Active Call Status
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {activeCalls.length > 0
                  ? `${activeCalls.length} Live`
                  : "Standby"}
              </p>
              <p className="mt-1 text-xs text-slate-600 truncate max-w-[230px]">
                {activeCalls.length > 0
                  ? `${activeCalls[0].callerName || "Caller"} • ${activeCalls[0].stage || activeCalls[0].status}`
                  : "No active calls right now"}
              </p>
            </div>
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                activeCalls.length > 0
                  ? "bg-sky-600 text-white animate-pulse"
                  : "bg-sky-50 text-sky-700"
              }`}
            >
              <PhoneCall className="h-5 w-5" />
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                Today&apos;s Bookings (IST)
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {todaysBookingsCount}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {bookings.length} total recorded • {doctors.length} doctors
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CalendarCheck className="h-5 w-5" />
            </div>
          </div>

          <div
            className={`rounded-2xl border-2 p-4 shadow-sm flex items-start justify-between ${
              unacknowledgedAlerts.length > 0
                ? "border-red-400 bg-red-50"
                : "border-emerald-200 bg-white"
            }`}
          >
            <div>
              <p
                className={`text-xs font-bold uppercase tracking-wide ${
                  unacknowledgedAlerts.length > 0
                    ? "text-red-700"
                    : "text-emerald-700"
                }`}
              >
                Unacknowledged Alerts
              </p>
              <p
                className={`mt-1 text-2xl font-extrabold ${
                  unacknowledgedAlerts.length > 0
                    ? "text-red-700"
                    : "text-slate-900"
                }`}
              >
                {unacknowledgedAlerts.length}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {acknowledgedAlerts.length} acknowledged today
              </p>
            </div>
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                unacknowledgedAlerts.length > 0
                  ? "bg-red-600 text-white"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              <ShieldAlert className="h-5 w-5" />
            </div>
          </div>
        </section>

        {/* Red Unacknowledged Emergency Cards */}
        {unacknowledgedAlerts.length > 0 && (
          <section
            aria-label="Unacknowledged emergency alerts"
            className="space-y-3"
          >
            {unacknowledgedAlerts.map((esc) => {
              const langBadge = getLanguageBadge(esc.language);
              const isAcking = acknowledgingId === esc.callId;
              return (
                <div
                  key={esc.callId}
                  role="alert"
                  className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />
                        <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
                          Emergency • Unacknowledged
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${langBadge.className}`}
                        >
                          {langBadge.label}
                        </span>
                        <span className="text-xs font-semibold text-red-800">
                          {formatISTDateTime(esc.updatedAt || esc.createdAt)}
                        </span>
                      </div>
                      <p className="text-base font-extrabold text-red-950">
                        {esc.callerName || "Caller"}
                        {esc.callerAge ? ` (${esc.callerAge} yrs)` : ""}
                      </p>
                      <p className="text-sm text-red-900">
                        <span className="font-bold">Reason:</span>{" "}
                        {esc.escalationReason || esc.symptoms || "Red-flag triggered"}
                      </p>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-red-800">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" />
                          Phone: {maskPhone(esc.phone)}
                        </span>
                        <span>Call ID: {esc.callId}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBriefId(esc.callId)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-900 hover:bg-red-100 transition"
                      >
                        <FileText className="h-4 w-4" />
                        Pre-visit brief
                      </button>
                      <button
                        type="button"
                        disabled={isAcking}
                        onClick={() => void handleAcknowledge(esc.callId)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 transition"
                      >
                        {isAcking ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Acknowledge
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Dropped-call Callback Alerts (if any) */}
        {callbackAlerts.length > 0 && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm space-y-2.5">
            <div className="flex items-center gap-2">
              <PhoneOff className="h-5 w-5 text-amber-800" />
              <h2 className="text-sm font-extrabold text-amber-950">
                Callback Needed ({callbackAlerts.length})
              </h2>
            </div>
            {callbackAlerts.map((cb) => (
              <div
                key={cb.callId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3"
              >
                <div className="text-xs text-slate-800">
                  <p className="font-bold text-slate-900">
                    {cb.callerName || "Caller"} • {maskPhone(cb.phone)}
                  </p>
                  <p className="text-slate-600">
                    {cb.disconnectReason || cb.symptoms || "Call disconnected"} •{" "}
                    {formatISTDateTime(cb.updatedAt || cb.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resolvingCallId === cb.callId}
                  onClick={() => void handleResolveCallback(cb.callId)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 transition"
                >
                  {resolvingCallId === cb.callId && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Mark Resolved
                </button>
              </div>
            ))}
          </section>
        )}

        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-sky-700" />
            <p className="mt-2 text-sm font-medium">Loading clinic dashboard...</p>
          </div>
        ) : (
          <>
            {/* Doctor Filter Chips */}
            <section className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500 mr-1">
                Filter by Doctor:
              </span>
              <button
                type="button"
                onClick={() => setSelectedDoctorId("ALL")}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  selectedDoctorId === "ALL"
                    ? "bg-sky-700 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                All Doctors ({doctors.length})
              </button>
              {doctors.map((doc) => (
                <button
                  key={doc.doctorId}
                  type="button"
                  onClick={() => setSelectedDoctorId(doc.doctorId)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    selectedDoctorId === doc.doctorId
                      ? "bg-sky-700 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {doc.name} ({doc.specialty})
                </button>
              ))}
            </section>

            {/* Single Call Table */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                    <PhoneCall className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Call Log &amp; Bookings
                    </h2>
                    <p className="text-xs text-slate-500">
                      IST timestamps • Phone numbers masked for privacy
                    </p>
                  </div>
                </div>
                {unacknowledgedAlerts.length === 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    All emergency alerts acknowledged
                  </span>
                )}
              </div>

              {filteredRows.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                  No calls or bookings recorded yet for this selection.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pr-4">IST Time</th>
                        <th className="py-3 pr-4">Lang</th>
                        <th className="py-3 pr-4">Patient</th>
                        <th className="py-3 pr-4">Masked Phone</th>
                        <th className="py-3 pr-4">Doctor / Dept</th>
                        <th className="py-3 pr-4">Outcome</th>
                        <th className="py-3 pr-4">Summary</th>
                        <th className="py-3 text-right">Brief</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.map((row) => {
                        const langBadge = getLanguageBadge(row.language);
                        return (
                          <tr
                            key={row.id}
                            className={
                              row.redFlagTriggered && !row.acknowledged
                                ? "bg-red-50/70 hover:bg-red-50"
                                : "hover:bg-slate-50"
                            }
                          >
                            <td className="py-3 pr-4 font-semibold text-slate-900 whitespace-nowrap">
                              {formatISTDateTime(row.timestamp)}
                            </td>
                            <td className="py-3 pr-4 whitespace-nowrap">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${langBadge.className}`}
                              >
                                {langBadge.label}
                              </span>
                            </td>
                            <td className="py-3 pr-4 font-bold text-slate-900 whitespace-nowrap">
                              {row.patientName}
                              {row.age ? `, ${row.age}` : ""}
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {maskPhone(row.phone)}
                            </td>
                            <td className="py-3 pr-4">
                              <p className="font-semibold text-slate-900">
                                {row.doctorName}
                              </p>
                              <p className="text-xs text-slate-500">
                                {row.department}
                              </p>
                            </td>
                            <td className="py-3 pr-4 whitespace-nowrap">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${getOutcomeBadgeClass(
                                  row.outcome
                                )}`}
                              >
                                {row.outcome.replace(/_/g, " ")}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-700 max-w-xs truncate">
                              {row.summary}
                            </td>
                            <td className="py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedBriefId(row.id)}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 transition"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                Pre-visit brief
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Today's Doctor Slots */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Stethoscope className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Today&apos;s Doctor Slots
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live slot availability across clinic doctors
                  </p>
                </div>
              </div>

              {filteredSlots.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                  No OPD slots scheduled for today (Sundays closed).
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredSlots.map((slot) => {
                    const isAvailable = slot.status === "AVAILABLE";
                    return (
                      <div
                        key={slot.slotId}
                        className={`flex items-center justify-between rounded-xl border p-3 ${
                          isAvailable
                            ? "border-emerald-200 bg-emerald-50/50"
                            : "border-slate-200 bg-slate-50"
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-slate-500" />
                            {slot.displayTime}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {slot.doctorName} • {slot.specialty}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            isAvailable
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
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

            {/* Winter Care Advisories */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Snowflake className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Winter Care Advisories
                  </h2>
                  <p className="text-xs text-slate-500">
                    Warm clothing, fog safety, medicine stock &amp; emergency alerts
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {advisories.map((adv) => (
                  <div
                    key={adv.advisoryId}
                    className={`rounded-xl border p-4 ${getAdvisoryStyle(
                      adv.severity
                    )}`}
                  >
                    <span className="inline-block rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                      {adv.category}
                    </span>
                    <h3 className="mt-2 font-extrabold text-sm">{adv.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed opacity-90">
                      {adv.message}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Pre-visit Brief Modal */}
      {selectedBrief && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => setSelectedBriefId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pre-visit-brief-title"
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <h2
                  id="pre-visit-brief-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Pre-visit Brief
                </h2>
                <p className="text-xs text-slate-500">
                  {formatISTDateTime(selectedBrief.timestamp)}
                  {selectedBrief.bookingId
                    ? ` • Ref ${selectedBrief.bookingId}`
                    : selectedBrief.callId
                    ? ` • Call ${selectedBrief.callId}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBriefId(null)}
                className="rounded-xl p-2 text-slate-600 hover:bg-slate-200/70 transition"
                aria-label="Close pre-visit brief"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              {/* Red-flag Status */}
              <div
                className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-2 font-bold text-xs ${
                  selectedBrief.redFlagTriggered
                    ? "border-red-300 bg-red-50 text-red-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                }`}
              >
                {selectedBrief.redFlagTriggered ? (
                  <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                )}
                <span>
                  Red-flag check:{" "}
                  {selectedBrief.redFlagTriggered
                    ? `Triggered${
                        selectedBrief.redFlagReason
                          ? ` — ${selectedBrief.redFlagReason}`
                          : ""
                      }`
                    : "Clear"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="font-bold uppercase tracking-wide text-slate-500">
                    Patient Name
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    {selectedBrief.patientName}
                    {selectedBrief.age ? `, ${selectedBrief.age}` : ""}
                  </p>
                  <p className="mt-0.5 font-mono text-slate-600">
                    {maskPhone(selectedBrief.phone)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="font-bold uppercase tracking-wide text-slate-500">
                    Language
                  </p>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    {getLanguageBadge(selectedBrief.language).label}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="font-bold uppercase tracking-wide text-slate-500">
                    Routed Department
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    {selectedBrief.department}
                  </p>
                  {selectedBrief.doctorName !== "—" && (
                    <p className="text-slate-600">{selectedBrief.doctorName}</p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="font-bold uppercase tracking-wide text-slate-500">
                    Booked Slot
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    {selectedBrief.bookedSlot}
                  </p>
                </div>
              </div>

              {/* Symptoms in Patient's Words (+ optional Phase 7 English translation) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Symptoms (in patient&apos;s words)
                  </p>
                  <p className="mt-1 text-sm text-slate-900">
                    {selectedBrief.symptoms}
                  </p>
                </div>

                {selectedBrief.translatedSymptoms && (
                  <div className="border-t border-slate-200 pt-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
                      Translated English Symptoms
                    </p>
                    <p className="mt-1 text-sm text-slate-900">
                      {selectedBrief.translatedSymptoms}
                    </p>
                  </div>
                )}

                {selectedBrief.doctorBrief && (
                  <div className="border-t border-slate-200 pt-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Summary Note
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      {selectedBrief.doctorBrief}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                  Demo data. Not a diagnosis.
                </p>
                <div className="flex items-center gap-2">
                  {selectedBrief.redFlagTriggered &&
                    !selectedBrief.acknowledged &&
                    selectedBrief.callId && (
                      <button
                        type="button"
                        disabled={acknowledgingId === selectedBrief.callId}
                        onClick={() =>
                          void handleAcknowledge(selectedBrief.callId!)
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 transition"
                      >
                        Acknowledge Alert
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setSelectedBriefId(null)}
                    className="inline-flex min-h-9 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

