import { HeartPulse } from "lucide-react";

export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-3">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-700 text-white shadow-sm">
        <HeartPulse size={22} strokeWidth={2.5} aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block text-lg font-extrabold tracking-tight text-slate-900">
          Anaya Winter Care
        </span>
        <span className="block text-[11px] font-semibold text-sky-700">
          Delhi Clinic Receptionist
        </span>
      </span>
    </span>
  );
}