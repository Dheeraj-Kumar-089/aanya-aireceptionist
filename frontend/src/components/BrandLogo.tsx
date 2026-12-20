import { Pulse } from "@phosphor-icons/react";

export function BrandLogo({ subtitle = "Winter Care Clinic" }: { subtitle?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className="grid h-7 w-7 shrink-0 place-items-center bg-[#15803D] text-white"
        aria-hidden="true"
      >
        <Pulse size={16} weight="bold" />
      </span>
      <span className="flex items-center gap-2">
        <span className="text-[14px] font-bold tracking-[0.06em] text-[#0F172A]">
          AANYA
        </span>
        <span className="hidden h-3.5 w-[1px] bg-[#D2DDD6] sm:block" aria-hidden="true" />
        <span className="hidden text-[11.5px] font-medium text-[#475569] sm:block">
          {subtitle}
        </span>
      </span>
    </span>
  );
}
