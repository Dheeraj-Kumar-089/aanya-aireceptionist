import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  Clock,
  LayoutDashboard,
  MapPin,
  Phone,
  Snowflake,
  Stethoscope,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { AnayaReceptionistPanel } from "@/components/AITriageDrawer";
import {
  checkHealth,
  fetchDashboard,
  wsUrl,
  type Advisory,
  type Doctor,
} from "@/services/triageService";

type CheckState = "idle" | "checking" | "ok" | "error";

export default function Index() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [advisories, setAdvisories] = useState<Advisory[]>([]);
  const [healthStatus, setHealthStatus] = useState<CheckState>("idle");
  const [healthNote, setHealthNote] = useState("Not checked");
  const [echoStatus, setEchoStatus] = useState<CheckState>("idle");
  const [echoNote, setEchoNote] = useState("Not tested");

  const echoWsRef = useRef<WebSocket | null>(null);

  const runHealthCheck = useCallback(async () => {
    setHealthStatus("checking");
    setHealthNote("Checking /health...");
    try {
      const res = await checkHealth();
      setHealthStatus("ok");
      setHealthNote(
        typeof res.status === "string"
          ? `Online (${res.status})`
          : "Backend online"
      );
    } catch {
      setHealthStatus("error");
      setHealthNote("Backend unreachable");
    }
  }, []);

  const runWsEchoTest = useCallback(() => {
    echoWsRef.current?.close();
    setEchoStatus("checking");
    setEchoNote("Connecting to /ws/voice?mode=echo...");

    let settled = false;
    const finish = (state: CheckState, note: string, ws?: WebSocket) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      setEchoStatus(state);
      setEchoNote(note);
      ws?.close();
    };

    const ws = new WebSocket(wsUrl("/ws/voice?mode=echo"));
    echoWsRef.current = ws;

    const timer = window.setTimeout(() => {
      finish("error", "Timed out (5s)", ws);
    }, 5000);

    ws.onopen = () => {
      ws.send("aanya-echo-ping");
    };

    ws.onmessage = (event) => {
      const preview =
        typeof event.data === "string"
          ? event.data.slice(0, 40)
          : "binary echo received";
      finish("ok", `Echo OK: ${preview}`, ws);
    };

    ws.onerror = () => {
      finish("error", "WebSocket failed", ws);
    };

    ws.onclose = () => {
      if (!settled) {
        finish("error", "Closed before echo");
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchDashboard()
      .then((data) => {
        if (!active) return;
        setDoctors(data.doctors || []);
        setAdvisories((data.advisories || []).filter((a) => a.active !== false));
        setHealthStatus("ok");
        setHealthNote(
          data.storageMode ? `Online (${data.storageMode})` : "Backend online"
        );
      })
      .catch(() => {
        if (!active) return;
        setHealthStatus("error");
        setHealthNote("Backend offline");
      });

    return () => {
      active = false;
      echoWsRef.current?.close();
    };
  }, []);

  const badgeTone = (state: CheckState) => {
    switch (state) {
      case "ok":
        return "border-emerald-200 bg-emerald-50 text-emerald-800";
      case "error":
        return "border-red-200 bg-red-50 text-red-800";
      case "checking":
        return "border-amber-200 bg-amber-50 text-amber-800";
      default:
        return "border-slate-200 bg-slate-50 text-slate-700";
    }
  };

  return (
    <main className="min-h-dvh overflow-x-hidden bg-gradient-to-b from-sky-50 via-white to-slate-50 pb-[env(safe-area-inset-bottom)] text-slate-900">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-sky-100 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex min-h-[72px] max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-8">
          <Link
            to="/"
            className="flex shrink-0 items-center"
            aria-label="Aanya Winter Care home"
          >
            <BrandLogo />
          </Link>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
              Demo data
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-3 py-1.5 text-xs font-semibold text-sky-800">
              <Clock className="h-3.5 w-3.5" />
              Mon–Sat, 10:30 AM – 6:00 PM IST
            </span>
            <Link
              to="/dashboard"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-sky-800"
            >
              <LayoutDashboard className="h-4 w-4" />
              Staff Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 space-y-5">
        {/* Mandatory Medical Disclaimer Banner */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm font-semibold text-amber-950 flex items-center gap-2.5">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-700" />
          <span>This is not medical advice. In an emergency call 112.</span>
        </div>

        {/* Two-Column Phone-Friendly Grid */}
        <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr] items-start">
          {/* Left: Voice & Text Receptionist */}
          <section aria-label="Talk to Aanya">
            <AnayaReceptionistPanel />
          </section>

          {/* Right: Clinic Info, Doctors, Emergency, Advisories & Diagnostics */}
          <aside className="space-y-4">
            {/* Clinic Details */}
            <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
              <h2 className="text-base font-extrabold text-slate-900">
                Aanya Winter Care Clinic
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                <MapPin className="h-4 w-4 text-sky-700 shrink-0" />
                Delhi Winter Care OPD • Mon–Sat, 10:30 AM – 6:00 PM IST
              </p>

              {/* Emergency Numbers */}
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5">
                <p className="text-xs font-extrabold uppercase tracking-wide text-red-900">
                  24/7 Emergency Contacts
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs font-bold text-red-800">
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" /> National: 112 / 108
                  </a>
                  <a
                    href="tel:08448025624"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" /> Helpline: 08448025624
                  </a>
                  <a
                    href="tel:09350538741"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" /> Ambulance: 09350538741
                  </a>
                  <a
                    href="tel:01122811700"
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" /> Desk: 011-22811700
                  </a>
                </div>
              </div>
            </div>

            {/* Our Doctors */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <Stethoscope className="h-5 w-5 text-sky-700" />
                <h2 className="text-base font-extrabold text-slate-900">
                  Clinic Doctors Today
                </h2>
              </div>
              {doctors.length === 0 ? (
                <div className="space-y-2 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">
                    Dr. Ambuj Garg — General Medicine
                  </p>
                  <p className="font-semibold text-slate-800">
                    Dr. Neeraj Jain — Pulmonology
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {doctors.map((doc) => (
                    <div
                      key={doc.doctorId}
                      className="rounded-xl border border-slate-100 bg-slate-50 p-3"
                    >
                      <p className="text-sm font-bold text-slate-900">
                        {doc.name}
                      </p>
                      <p className="text-xs font-semibold text-sky-700">
                        {doc.specialty} • {doc.room}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {doc.opdHours}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Winter Advisories */}
            {advisories.length > 0 && (
              <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <Snowflake className="h-5 w-5 text-sky-700" />
                  <h2 className="text-base font-extrabold text-slate-900">
                    Winter Safety Tips
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {advisories.slice(0, 3).map((adv) => (
                    <div
                      key={adv.advisoryId}
                      className="rounded-xl bg-sky-50/70 border border-sky-100 p-3"
                    >
                      <p className="text-xs font-extrabold text-sky-900">
                        {adv.title}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        {adv.message}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Phase 1 System Check (Health + WebSocket Echo) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-sky-700" />
                  <h2 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                    Connection Check
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void runHealthCheck()}
                    disabled={healthStatus === "checking"}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Health
                  </button>
                  <button
                    type="button"
                    onClick={runWsEchoTest}
                    disabled={echoStatus === "checking"}
                    className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                  >
                    WS Echo
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold">
                <div
                  className={`rounded-lg border px-2.5 py-1.5 truncate ${badgeTone(
                    healthStatus
                  )}`}
                  title={healthNote}
                >
                  API: {healthNote}
                </div>
                <div
                  className={`rounded-lg border px-2.5 py-1.5 truncate ${badgeTone(
                    echoStatus
                  )}`}
                  title={echoNote}
                >
                  WS: {echoNote}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
