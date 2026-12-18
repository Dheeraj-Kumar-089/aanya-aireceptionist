import { useState, useEffect, useCallback } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  Check,
  Loader2,
  PhoneForwarded,
  Radio,
  RefreshCw,
  Snowflake,
  Stethoscope,
} from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import {
  fetchDashboard,
  resolveCallbackAlert,
  subscribeClinicEvents,
} from "@/services/triageService";
import type { DashboardData } from "@/types";

export default function ClerkQueue() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    try {
      const result = await fetchDashboard();
      setData(result);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load staff dashboard."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(true);

    const unsubscribe = subscribeClinicEvents(
      (eventType, payload) => {
        if (eventType === "snapshot" && payload && typeof payload === "object") {
          setData(payload as DashboardData);
          setIsLoading(false);
          setError(null);
          return;
        }
        void loadDashboard(false);
      },
      (connected) => setSseConnected(connected)
    );

    const fallbackPoll = setInterval(() => {
      void loadDashboard(false);
    }, 15000);

    return () => {
      unsubscribe();
      clearInterval(fallbackPoll);
    };
  }, [loadDashboard]);

  const handleMarkCalledBack = async (callId: string) => {
    try {
      await resolveCallbackAlert(callId);
      await loadDashboard(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update callback alert."
      );
    }
  };

  const severityBadge = (severity: string) => {
    switch (severity) {
      case "critical":
        return "bg-red-100 text-red-800";
      case "warning":
        return "bg-amber-100 text-amber-900";
      default:
        return "bg-emerald-100 text-emerald-800";
    }
  };

  const activeCalls = data?.activeCalls ?? [];
  const callbackAlerts = data?.callbackAlerts ?? [];

  return (
    <NavigationShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Clinic Staff Dashboard
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  sseConnected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    sseConnected ? "bg-emerald-600 animate-pulse" : "bg-amber-500"
                  }`}
                />
                {sseConnected ? "SSE Live (<50ms)" : "Syncing..."}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Real-time calls, disconnect watchdog, escalations, and bookings ({data?.storageMode || "connecting..."}).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800"
          >
            {error}
          </div>
        )}

        {isLoading && !data ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#15803D]" />
            <p className="mt-2">Loading live clinic queue...</p>
          </div>
        ) : (
          <>
            {/* 0. Live Active Calls + Callback Watchdog */}
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                    <Radio className="h-5 w-5 text-[#15803D]" />
                    Live Active Calls ({activeCalls.length})
                  </h2>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                    Real-Time
                  </span>
                </div>
                {activeCalls.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-slate-50 p-3.5 text-sm text-slate-600">
                    No callers currently mid-conversation.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {activeCalls.map((call) => (
                      <article
                        key={call.callId}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-sm text-slate-900">
                            {call.callerName} ({call.language})
                          </strong>
                          <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white">
                            {call.stage}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-700">
                          Last heard: &ldquo;{call.lastUtterance || "Connected"}&rdquo;
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-lg font-extrabold text-amber-950">
                    <PhoneForwarded className="h-5 w-5 text-amber-700" />
                    Mid-Call Disconnect Alerts ({callbackAlerts.length})
                  </h2>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                    Watchdog
                  </span>
                </div>
                {callbackAlerts.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-slate-50 p-3.5 text-sm text-slate-600">
                    No abnormal call drops needing callback.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {callbackAlerts.map((alert) => (
                      <article
                        key={alert.callId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5"
                      >
                        <div>
                          <strong className="text-sm text-amber-950">
                            {alert.callerName} · {alert.phone}
                          </strong>
                          <p className="mt-0.5 text-xs text-amber-900">
                            {alert.disconnectReason || alert.summary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleMarkCalledBack(alert.callId)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Mark Called Back
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* 1. Emergency Escalations */}
            <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-red-900">
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                  Emergency Escalations ({data?.escalations.length ?? 0})
                </h2>
                <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">
                  Priority
                </span>
              </div>

              {!data?.escalations.length ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  No active emergency escalations right now.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {data.escalations.map((item) => (
                    <article
                      key={item.callId}
                      className="rounded-xl border border-red-200 bg-red-50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-base text-red-950">
                          {item.callerName}
                          {item.callerAge ? `, ${item.callerAge}` : ""}
                        </strong>
                        <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
                          {item.escalationStatus || "ESCALATED"}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-red-900">
                        {item.escalationReason || item.symptoms}
                      </p>
                      <p className="mt-1 text-xs text-red-800">
                        Numbers shared:{" "}
                        {(item.emergencyNumbersGiven || []).join(", ") ||
                          "112, 108, 08448025624"}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* 2. Confirmed Bookings */}
            <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                  <CalendarCheck2 className="h-5 w-5 text-[#15803D]" />
                  Confirmed Bookings ({data?.bookings.length ?? 0})
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                  <Stethoscope className="h-3.5 w-3.5" />
                  {data?.doctors.length ?? 0} Doctors Active
                </span>
              </div>

              {!data?.bookings.length ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  No bookings recorded yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                        <th className="py-2.5 pr-4">Booking ID</th>
                        <th className="py-2.5 pr-4">Patient</th>
                        <th className="py-2.5 pr-4">Doctor</th>
                        <th className="py-2.5 pr-4">Slot</th>
                        <th className="py-2.5 pr-4">Doctor Pre-Visit Brief</th>
                        <th className="py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.bookings.map((b) => (
                        <tr key={b.bookingId}>
                          <td className="py-3 pr-4 font-mono text-xs font-bold text-slate-700">
                            {b.bookingId}
                          </td>
                          <td className="py-3 pr-4 font-semibold text-slate-900">
                            {b.patientName}
                            {b.age ? ` (${b.age})` : ""}
                          </td>
                          <td className="py-3 pr-4 text-slate-700">
                            {b.doctorName}
                          </td>
                          <td className="py-3 pr-4 font-semibold text-slate-900">
                            {b.date} · {b.displayTime}
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {b.doctorBrief || b.symptoms || "—"}
                          </td>
                          <td className="py-3">
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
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

            {/* 3. Winter Care Advisories */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <Snowflake className="h-5 w-5 text-[#0F766E]" />
                Winter Care Advisories
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {(data?.advisories || []).map((adv) => (
                  <article
                    key={adv.advisoryId}
                    className="rounded-xl border border-slate-200 bg-[#FAFAF9] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm font-extrabold text-slate-900">
                        {adv.title}
                      </strong>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${severityBadge(
                          adv.severity
                        )}`}
                      >
                        {adv.category}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-600">{adv.message}</p>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </NavigationShell>
  );
}
