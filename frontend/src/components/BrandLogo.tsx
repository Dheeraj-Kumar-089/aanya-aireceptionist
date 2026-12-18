import { HeartPulse } from "lucide-react";

export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-3">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#15803D] text-white shadow-sm">
        <HeartPulse size={23} strokeWidth={2.5} aria-hidden="true" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-xl font-extrabold tracking-tight text-[#15803D]">
          Aanya
        </span>
        <span className="text-xs font-semibold text-slate-500">
          Winter Care Desk
        </span>
      </span>
    </span>
  );
}
