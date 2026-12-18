"use client";

import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CalendarCheck,
  RefreshCw,
  Stethoscope,
  Snowflake,
  Phone,
  Clock,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import {
  fetchDashboard,
  fetchSlots,
  type Advisory,
  type Booking,
  type CallLog,
  type ClinicSlot,
  type Doctor,
} from "@/services/triageService";

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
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

export default function ClerkQueue() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [escalations, setEscalations] = useState<CallLog[]>([]);
  const [advisories, setAdvisories] = useState<Advisory[]>([]);
  const [slots, setSlots] = useState<ClinicSlot[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("ALL");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const loadDashboard = useCallback(async (silent = false) => {
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);

    try {
      const todayIST = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

      const [dash, todaySlots] = await Promise.all([
        fetchDashboard(),
        fetchSlots({ date: todayIST }),
      ]);

      setDoctors(dash.doctors || []);
      setBookings(dash.bookings || []);
      setEscalations(dash.escalations || []);
      setAdvisories((dash.advisories || []).filter((a) => a.active !== false));
      setSlots(todaySlots || []);
      setLastUpdated(
        new Date().toLocaleTimeString("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    } catch (err: any) {
      setError(
        err?.message ||
          "Could not load dashboard data. Make sure the backend server is running."
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
    const timer = window.setInterval(() => {
      void loadDashboard(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  const filteredBookings =
    selectedDoctorId === "ALL"
      ? bookings
      : bookings.filter((b) => b.doctorId === selectedDoctorId);

  const filteredSlots =
    selectedDoctorId === "ALL"
      ? slots
      : slots.filter((s) => s.doctorId === selectedDoctorId);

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
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Staff Dashboard — Anaya Winter Care Clinic
              </h1>
              <p className="text-xs text-slate-500">
                Delhi OPD • Live Bookings, Escalations &amp; Winter Advisories
                {lastUpdated ? ` • Updated ${lastUpdated}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            disabled={isRefreshing}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-60 transition"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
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
              className="ml-3 font-bold text-red-900"
            >
              ×
            </button>
          </div>
        )}

        {/* Quick Summary Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-red-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-red-700">
              Escalations
            </p>
            <p className="mt-1 text-2xl font-extrabold text-red-700">
              {escalations.length}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
              Bookings
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">
              {bookings.length}
            </p>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
              Clinic Doctors
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">
              {doctors.length}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
              Winter Alerts
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">
              {advisories.length}
            </p>
          </div>
        </section>

        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-sky-700" />
            <p className="mt-2 text-sm font-medium">Loading clinic dashboard...</p>
          </div>
        ) : (
          <>
            {/* 1. Highlighted Emergency Escalations */}
            <section className="rounded-2xl border-2 border-red-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 text-red-700">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Emergency Escalations
                  </h2>
                  <p className="text-xs text-slate-500">
                    Calls flagged for chest pain, breathing trouble, or urgent symptoms
                  </p>
                </div>
              </div>

              {escalations.length === 0 ? (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4 text-sm text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                  <span>No active emergency escalations right now.</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {escalations.map((esc) => (
                    <div
                      key={esc.callId}
                      className="rounded-xl border-2 border-red-300 bg-red-50 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />
                          <span className="font-extrabold text-red-950">
                            {esc.callerName || "Caller"}
                            {esc.callerAge ? ` (${esc.callerAge} yrs)` : ""}
                          </span>
                          <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            {esc.escalationStatus || "ESCALATED"}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-red-800">
                          {formatDateTime(esc.updatedAt || esc.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-red-900">
                        <span className="font-bold">Reason:</span>{" "}
                        {esc.escalationReason || esc.symptoms}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-red-800">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" />
                          Caller Phone: {esc.phone || "Not provided"}
                        </span>
                        <span>Call ID: {esc.callId}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Doctor Filter Chips (Simple for 1 clinic, few doctors) */}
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

            {/* 2. Today's Bookings */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <CalendarCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Today&apos;s Bookings
                  </h2>
                  <p className="text-xs text-slate-500">
                    Appointments booked by Anaya or the front desk
                  </p>
                </div>
              </div>

              {filteredBookings.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                  No bookings yet for this selection.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pr-4">Time</th>
                        <th className="py-3 pr-4">Patient</th>
                        <th className="py-3 pr-4">Doctor</th>
                        <th className="py-3 pr-4">Symptoms</th>
                        <th className="py-3 pr-4">Ref ID</th>
                        <th className="py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredBookings.map((b) => (
                        <tr key={b.bookingId} className="hover:bg-slate-50">
                          <td className="py-3 pr-4 font-bold text-slate-900 whitespace-nowrap">
                            {b.displayTime}
                            <span className="block text-xs font-normal text-slate-500">
                              {b.date}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-bold text-slate-900">
                              {b.patientName}
                              {b.age ? `, ${b.age}` : ""}
                            </p>
                            <p className="text-xs text-slate-500">{b.phone}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-slate-900">
                              {b.doctorName}
                            </p>
                            <p className="text-xs text-slate-500">{b.specialty}</p>
                          </td>
                          <td className="py-3 pr-4 text-slate-700 max-w-xs">
                            {b.symptoms || "—"}
                          </td>
                          <td className="py-3 pr-4 text-xs font-mono text-slate-600">
                            {b.bookingId}
                          </td>
                          <td className="py-3">
                            <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                              {b.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 3. Today's Doctor Slots */}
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

            {/* 4. Winter Advisories */}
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
                    className={`rounded-xl border p-4 ${getAdvisoryStyle(adv.severity)}`}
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
    </div>
  );
}

