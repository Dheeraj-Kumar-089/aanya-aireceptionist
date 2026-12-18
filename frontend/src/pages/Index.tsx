import { Link } from "react-router-dom";
import {
  LayoutDashboard,
  PhoneCall,
  ShieldCheck,
  Snowflake,
  Stethoscope,
} from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { AITriageDrawer } from "@/components/AITriageDrawer";

export default function Index() {
  return (
    <NavigationShell>
      <div className="grid items-start gap-8 lg:grid-cols-[0.95fr_1.05fr]">
        <section className="space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-1.5 text-sm font-bold text-[#0F766E]">
            <Snowflake className="h-4 w-4" />
            Winter Care Reception Desk · Delhi
          </span>

          <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">
            Not just another <span className="text-[#15803D]">hold tone.</span>
          </h1>

          <p className="text-lg leading-relaxed text-slate-600">
            Speak or type with <strong>Aanya</strong> in English or Hindi. No
            waiting on hold—Aanya asks one calm question at a time, checks
            doctor slots, and alerts clinic staff immediately for urgent signs.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Stethoscope className="h-5 w-5 text-[#15803D]" />
                <span>Winter OPD Doctors</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Dr. Ambuj Garg (General Medicine) &amp; Dr. Neeraj Jain
                (Pulmonology).
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <ShieldCheck className="h-5 w-5 text-[#15803D]" />
                <span>Zero Diagnosis Safety</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Chest pain or breathing trouble immediately routes to emergency
                helplines.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-950">
            <div className="flex items-center gap-2 font-extrabold">
              <PhoneCall className="h-4 w-4 text-red-700" />
              <span>24/7 Emergency Contacts</span>
            </div>
            <p className="mt-1 font-semibold">
              National Emergency: 112 · Clinic Emergency: 08448025624 ·
              Ambulance: 09350538741
            </p>
          </div>

          <Link
            to="/dashboard"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
          >
            <LayoutDashboard className="h-4 w-4 text-[#15803D]" />
            Open Clinic Staff Dashboard
          </Link>
        </section>

        <section aria-label="Aanya Receptionist Chat">
          <AITriageDrawer inline />
        </section>
      </div>
    </NavigationShell>
  );
}
