import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  MapPin,
  Phone,
  Snowflake,
  Stethoscope,
  Warning,
} from "@phosphor-icons/react";
import { AnayaReceptionistPanel } from "@/components/AITriageDrawer";
import { TopCommandHeader } from "@/components/navigation/NavigationShell";
import {
  GsapStaggerGroup,
  LivePulseSquare,
  PageTransition,
} from "@/components/motion/MotionPrimitives";
import {
  fetchDashboard,
  type Advisory,
  type Doctor,
} from "@/services/triageService";

const EMERGENCY_LINES = [
  { label: "National", number: "112", display: "112 / 108" },
  { label: "Helpline", number: "08448025624", display: "08448025624" },
  { label: "Ambulance", number: "09350538741", display: "09350538741" },
  { label: "Clinic Desk", number: "01122811700", display: "011-22811700" },
];

export default function Index() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [advisories, setAdvisories] = useState<Advisory[]>([]);

  useEffect(() => {
    let active = true;
    fetchDashboard()
      .then((data) => {
        if (!active) return;
        setDoctors(data.doctors || []);
        setAdvisories((data.advisories || []).filter((a) => a.active !== false));
      })
      .catch(() => {
        // Keep clinic directory visible even when live schedule is unavailable
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-dvh overflow-x-hidden bg-[#F4F7F5] pb-[env(safe-area-inset-bottom)] text-[#0F172A]">
      {/* Sticky 52px Top Command Header */}
      <TopCommandHeader
        subtitle="Winter Care Clinic"
        rightSlot={
          <>
            <span className="clinic-mono hidden items-center gap-1.5 border border-[#D2DDD6] bg-[#F4F7F5] px-2.5 py-1 text-[11px] font-medium text-[#475569] lg:inline-flex">
              <Clock size={12} weight="regular" aria-hidden="true" />
              IST 10:30–18:00
            </span>
            <Link
              to="/dashboard"
              className="ghost-button h-8 border-[#0F172A] px-3 text-[11.5px]"
            >
              <span>Staff View</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </>
        }
      />

      {/* Slim Medical Disclaimer Strip */}
      <div className="border-b border-[#D2DDD6] bg-[#FFFBEB]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 border-l-[3px] border-l-[#D97706] px-4 py-2 sm:px-6">
          <p className="flex items-center gap-2 text-[12px] font-medium text-[#92400E]">
            <Warning
              size={14}
              weight="fill"
              className="shrink-0 text-[#D97706]"
              aria-hidden="true"
            />
            <span>This is not medical advice. In an emergency call 112.</span>
          </p>
          <a
            href="tel:112"
            className="inline-flex h-6 items-center gap-1.5 bg-[#B91C1C] px-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-white transition-colors hover:bg-[#991B1B]"
          >
            <Phone size={11} weight="fill" aria-hidden="true" />
            <span className="clinic-mono">Call 112</span>
          </a>
        </div>
      </div>

      {/* Main 12-Column Swiss Hairline Workspace */}
      <PageTransition>
        <main className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
          <div className="grid border border-[#D2DDD6] bg-white lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.75fr)]">
            {/* Left Primary Column — Aanya Voice & Text Console */}
            <section
              aria-label="Talk to Aanya"
              className="border-b border-[#D2DDD6] lg:border-b-0 lg:border-r"
            >
              <AnayaReceptionistPanel />
            </section>

            {/* Right Intelligence Rail — Stacked Hairline Panels */}
            <aside className="flex flex-col divide-y divide-[#D2DDD6] bg-white">
              {/* Panel 1: Clinic & 24/7 Emergency Contacts */}
              <GsapStaggerGroup className="p-4">
                <div data-stagger-item>
                  <p className="clinic-section-kicker">Clinic Information</p>
                  <h2 className="mt-1 text-[14px] font-semibold text-[#0F172A]">
                    Aanya Winter Care Clinic
                  </h2>
                  <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#475569]">
                    <MapPin
                      size={13}
                      weight="regular"
                      className="shrink-0 text-[#15803D]"
                      aria-hidden="true"
                    />
                    <span>Mon–Sat, 10:30 AM – 6:00 PM IST</span>
                  </p>
                </div>

                <div data-stagger-item className="mt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="clinic-section-kicker text-[#B91C1C]">
                      24/7 Emergency Lines
                    </span>
                    <span className="clinic-mono text-[10px] font-medium text-[#B91C1C]">
                      DIRECT DIAL
                    </span>
                  </div>
                  <div className="grid grid-cols-2 border-l border-t border-[#D2DDD6]">
                    {EMERGENCY_LINES.map((line) => (
                      <a
                        key={line.number}
                        href={`tel:${line.number}`}
                        className="group border-b border-r border-[#D2DDD6] border-l-[2px] border-l-[#B91C1C]/75 bg-[#FEF2F2]/40 px-2.5 py-2 transition-colors hover:bg-[#FEF2F2]"
                      >
                        <span className="block text-[10.5px] font-medium uppercase tracking-[0.04em] text-[#64748B]">
                          {line.label}
                        </span>
                        <span className="clinic-mono mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-[#B91C1C] group-hover:underline">
                          <Phone size={11} weight="fill" aria-hidden="true" />
                          {line.display}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </GsapStaggerGroup>

              {/* Panel 2: Doctors On Duty Today */}
              <div className="p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Stethoscope
                      size={14}
                      weight="regular"
                      className="text-[#15803D]"
                      aria-hidden="true"
                    />
                    <h2 className="clinic-section-kicker">Doctors On Duty</h2>
                  </div>
                  <span className="clinic-mono text-[11px] text-[#64748B]">
                    {doctors.length || 2} ACTIVE
                  </span>
                </div>

                {doctors.length === 0 ? (
                  <div className="divide-y divide-[#D2DDD6] border border-[#D2DDD6]">
                    <div className="flex items-center justify-between px-3 py-2">
                      <div>
                        <p className="text-[12.5px] font-semibold text-[#0F172A]">
                          Dr. Ambuj Garg
                        </p>
                        <p className="text-[11px] text-[#475569]">
                          General Medicine
                        </p>
                      </div>
                      <LivePulseSquare colorClass="bg-[#15803D]" active />
                    </div>
                    <div className="flex items-center justify-between px-3 py-2">
                      <div>
                        <p className="text-[12.5px] font-semibold text-[#0F172A]">
                          Dr. Neeraj Jain
                        </p>
                        <p className="text-[11px] text-[#475569]">
                          Pulmonology
                        </p>
                      </div>
                      <LivePulseSquare colorClass="bg-[#15803D]" active />
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-[#D2DDD6] border border-[#D2DDD6]">
                    {doctors.map((doc) => (
                      <div
                        key={doc.doctorId}
                        className="flex items-start justify-between gap-2 px-3 py-2.5 transition-colors hover:bg-[#F4F7F5]"
                      >
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold text-[#0F172A]">
                            {doc.name}
                          </p>
                          <p className="text-[11px] font-medium text-[#15803D]">
                            {doc.specialty} · {doc.room}
                          </p>
                          <p className="clinic-mono mt-0.5 text-[10.5px] text-[#64748B]">
                            {doc.opdHours}
                          </p>
                        </div>
                        <LivePulseSquare
                          colorClass="bg-[#15803D]"
                          active
                          className="mt-1.5"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Panel 3: Winter Safety Advisories */}
              {advisories.length > 0 && (
                <div className="p-4">
                  <div className="mb-2.5 flex items-center gap-1.5">
                    <Snowflake
                      size={14}
                      weight="regular"
                      className="text-[#15803D]"
                      aria-hidden="true"
                    />
                    <h2 className="clinic-section-kicker">
                      Winter Safety Tips
                    </h2>
                  </div>
                  <div className="divide-y divide-[#D2DDD6] border border-[#D2DDD6]">
                    {advisories.slice(0, 3).map((adv) => (
                      <div
                        key={adv.advisoryId}
                        className="border-l-[2px] border-l-[#15803D] bg-[#F8FBF9] px-3 py-2"
                      >
                        <p className="text-[12px] font-semibold text-[#0F172A]">
                          {adv.title}
                        </p>
                        <p className="mt-0.5 text-[11.5px] leading-[1.45] text-[#475569]">
                          {adv.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        </main>
      </PageTransition>
    </div>
  );
}
