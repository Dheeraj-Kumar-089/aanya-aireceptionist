import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type HTMLMotionProps,
} from "motion/react";
import gsap from "gsap";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Shared Swiss-editorial spring / easing curves (motion.dev inspired)       */
/* -------------------------------------------------------------------------- */

export const SWISS_SPRING = {
  type: "spring" as const,
  stiffness: 520,
  damping: 40,
  mass: 0.7,
};

export const SWISS_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/* -------------------------------------------------------------------------- */
/*  1. MotionTabs — smooth layoutId sliding indicator (underline or block)    */
/* -------------------------------------------------------------------------- */

export interface MotionTabOption<T extends string> {
  value: T;
  label: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
}

interface MotionTabsProps<T extends string> {
  options: Array<MotionTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  variant?: "underline" | "block" | "dark";
  size?: "sm" | "md";
  ariaLabel: string;
  className?: string;
}

export function MotionTabs<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  variant = "block",
  size = "sm",
  ariaLabel,
  className,
}: MotionTabsProps<T>) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center",
        variant === "underline"
          ? "gap-1 border-b border-transparent"
          : "border border-[#D2DDD6] bg-[#F4F7F5] p-0.5",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              size === "sm" ? "px-2.5 py-1 text-[11.5px]" : "px-3.5 py-2 text-[12.5px]",
              variant === "underline"
                ? active
                  ? "text-[#15803D]"
                  : "text-[#475569] hover:text-[#0F172A]"
                : active
                ? "text-white"
                : "text-[#475569] hover:text-[#0F172A]"
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={prefersReduced ? { duration: 0 } : SWISS_SPRING}
                className={cn(
                  "pointer-events-none absolute",
                  variant === "underline"
                    ? "inset-x-0 bottom-[-1px] h-[2px] bg-[#15803D]"
                    : variant === "dark"
                    ? "inset-0 bg-[#0F172A]"
                    : "inset-0 bg-[#15803D]"
                )}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {opt.label}
              {opt.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. TypewriterText — natural streaming character reveal with block cursor  */
/* -------------------------------------------------------------------------- */

interface TypewriterTextProps {
  text: string;
  speedMs?: number;
  animate?: boolean;
  className?: string;
  showCursor?: boolean;
  onComplete?: () => void;
}

export function TypewriterText({
  text,
  speedMs = 14,
  animate: shouldAnimate = true,
  className,
  showCursor = true,
  onComplete,
}: TypewriterTextProps) {
  const prefersReduced = useReducedMotion();
  const [displayedCount, setDisplayedCount] = useState(
    !shouldAnimate || prefersReduced ? text.length : 0
  );
  const completedRef = useRef(false);

  useEffect(() => {
    if (!shouldAnimate || prefersReduced) {
      setDisplayedCount(text.length);
      return;
    }

    completedRef.current = false;
    setDisplayedCount(0);

    // Use graphemes-friendly step size so Hindi Devanagari stays snappy
    const step = text.length > 140 ? 3 : text.length > 70 ? 2 : 1;
    let current = 0;

    const timer = window.setInterval(() => {
      current = Math.min(text.length, current + step);
      setDisplayedCount(current);
      if (current >= text.length) {
        window.clearInterval(timer);
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete?.();
        }
      }
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [text, speedMs, shouldAnimate, prefersReduced, onComplete]);

  const isTyping = displayedCount < text.length;

  return (
    <span className={className}>
      {text.slice(0, displayedCount)}
      {showCursor && isTyping && !prefersReduced && (
        <motion.span
          aria-hidden="true"
          animate={{ opacity: [1, 0, 1] }}
          transition={{ duration: 0.72, repeat: Infinity, ease: "linear" }}
          className="ml-0.5 inline-block h-[0.95em] w-[6px] translate-y-[2px] bg-[#15803D]"
        />
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. TactileButton — sharp spring-pressed button with loading state         */
/* -------------------------------------------------------------------------- */

interface TactileButtonProps extends Omit<HTMLMotionProps<"button">, "children"> {
  children: ReactNode;
  variant?: "primary" | "dark" | "ghost" | "danger" | "danger-outline";
  size?: "xs" | "sm" | "md" | "lg";
  loading?: boolean;
  loadingLabel?: ReactNode;
}

export function TactileButton({
  children,
  variant = "ghost",
  size = "sm",
  loading = false,
  loadingLabel,
  className,
  disabled,
  type = "button",
  ...rest
}: TactileButtonProps) {
  const prefersReduced = useReducedMotion();

  const variantClass = {
    primary:
      "bg-[#15803D] text-white border border-[#15803D] hover:bg-[#166534] hover:border-[#166534]",
    dark:
      "bg-[#0F172A] text-white border border-[#0F172A] hover:bg-[#1E293B] hover:border-[#1E293B]",
    ghost:
      "bg-white text-[#0F172A] border border-[#D2DDD6] hover:bg-[#EBF2EE] hover:border-[#94A3B8]",
    danger:
      "bg-[#B91C1C] text-white border border-[#B91C1C] hover:bg-[#991B1B] hover:border-[#991B1B]",
    "danger-outline":
      "bg-white text-[#B91C1C] border border-[#DC2626]/45 hover:bg-[#FEF2F2] hover:border-[#B91C1C]",
  }[variant];

  const sizeClass = {
    xs: "h-7 px-2 text-[11px]",
    sm: "h-8 px-3 text-[12px]",
    md: "h-10 px-4 text-[12.5px]",
    lg: "h-11 px-5 text-[13px]",
  }[size];

  return (
    <motion.button
      type={type}
      disabled={disabled || loading}
      whileHover={prefersReduced || disabled || loading ? undefined : { y: -0.5 }}
      whileTap={prefersReduced || disabled || loading ? undefined : { scale: 0.98, y: 0 }}
      transition={SWISS_SPRING}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-none font-semibold tracking-[0.01em] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variantClass,
        sizeClass,
        className
      )}
      {...rest}
    >
      {loading ? (
        <>
          <ClinicalSquareBars
            colorClass={
              variant === "ghost" || variant === "danger-outline"
                ? "bg-[#15803D]"
                : "bg-white"
            }
          />
          {loadingLabel ?? children}
        </>
      ) : (
        children
      )}
    </motion.button>
  );
}

/* -------------------------------------------------------------------------- */
/*  4. ClinicalSquareBars & ClinicalLoader — sharp Swiss loading states       */
/* -------------------------------------------------------------------------- */

export function ClinicalSquareBars({
  colorClass = "bg-[#15803D]",
  className,
}: {
  colorClass?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex items-center gap-[3px]", className)}
    >
      {[0, 1, 2].map((idx) => (
        <motion.span
          key={idx}
          className={cn("block h-[5px] w-[5px]", colorClass)}
          animate={
            prefersReduced
              ? { opacity: 1 }
              : { opacity: [0.25, 1, 0.25], scaleY: [0.7, 1.2, 0.7] }
          }
          transition={{
            duration: 0.85,
            repeat: Infinity,
            delay: idx * 0.14,
            ease: "easeInOut",
          }}
        />
      ))}
    </span>
  );
}

export function ClinicalLoader({
  label = "Loading clinical records...",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 border border-[#D2DDD6] bg-white px-6 py-10",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <ClinicalSquareBars />
        <span className="clinic-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#475569]">
          {label}
        </span>
      </div>
      <div className="grid w-full max-w-xl grid-cols-3 gap-3 pt-2">
        <div className="clinical-skeleton h-10" />
        <div className="clinical-skeleton h-10" />
        <div className="clinical-skeleton h-10" />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. VoiceWaveform — crisp architectural bars synced to voice state         */
/* -------------------------------------------------------------------------- */

export type WaveformMode = "idle" | "listening" | "hearing" | "speaking" | "thinking";

export function VoiceWaveform({
  mode = "idle",
  barClassName = "bg-white/90",
  bars = 7,
  className,
}: {
  mode?: WaveformMode;
  barClassName?: string;
  bars?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const baseHeights = [0.28, 0.52, 0.36, 0.78, 0.44, 0.64, 0.3, 0.58, 0.4];

  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex h-4 items-center gap-[2.5px]", className)}
    >
      {Array.from({ length: bars }).map((_, idx) => {
        const peak = baseHeights[idx % baseHeights.length];
        const animateState =
          prefersReduced || mode === "idle"
            ? { scaleY: 0.25 }
            : mode === "hearing"
            ? { scaleY: [0.3, Math.min(1, peak + 0.28), 0.28] }
            : mode === "speaking"
            ? { scaleY: [0.25, peak + 0.12, 0.4, peak * 0.9, 0.25] }
            : mode === "listening"
            ? { scaleY: [0.22, 0.48 + (idx % 2) * 0.18, 0.22] }
            : { scaleY: [0.2, 0.55, 0.2] };

        const duration =
          mode === "hearing"
            ? 0.42 + (idx % 3) * 0.08
            : mode === "speaking"
            ? 0.65 + (idx % 3) * 0.12
            : 1.05 + (idx % 3) * 0.16;

        return (
          <motion.span
            key={idx}
            className={cn("block h-full w-[2px] origin-center", barClassName)}
            animate={animateState}
            transition={{
              duration,
              repeat: mode === "idle" || prefersReduced ? 0 : Infinity,
              delay: idx * 0.06,
              ease: "easeInOut",
            }}
          />
        );
      })}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  6. LivePulseSquare — sharp 6×6px status indicator                         */
/* -------------------------------------------------------------------------- */

export function LivePulseSquare({
  colorClass = "bg-[#15803D]",
  active = false,
  className,
}: {
  colorClass?: string;
  active?: boolean;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <span className={cn("relative inline-flex h-2 w-2 shrink-0", className)}>
      {active && !prefersReduced && (
        <motion.span
          aria-hidden="true"
          className={cn("absolute inset-0", colorClass)}
          animate={{ scale: [1, 2], opacity: [0.55, 0] }}
          transition={{ duration: 1.25, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      <span className={cn("relative block h-2 w-2", colorClass)} />
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  7. AnimatedNumber — smooth tabular rolling counter for KPI values         */
/* -------------------------------------------------------------------------- */

export function AnimatedNumber({
  value,
  pad = 0,
  className,
}: {
  value: number;
  pad?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const motionValue = useMotionValue(value);
  const rounded = useTransform(motionValue, (latest) => {
    const n = Math.round(latest);
    return pad > 0 ? String(n).padStart(pad, "0") : String(n);
  });

  useEffect(() => {
    if (prefersReduced) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, {
      duration: 0.45,
      ease: SWISS_EASE,
    });
    return () => controls.stop();
  }, [value, motionValue, prefersReduced]);

  return <motion.span className={className}>{rounded}</motion.span>;
}

/* -------------------------------------------------------------------------- */
/*  8. GsapStaggerGroup — Swiss hairline entrance via GSAP + matchMedia       */
/* -------------------------------------------------------------------------- */

export function GsapStaggerGroup({
  children,
  className,
  selector = "[data-stagger-item]",
  y = 10,
  stagger = 0.045,
  delay = 0.02,
}: {
  children: ReactNode;
  className?: string;
  selector?: string;
  y?: number;
  stagger?: number;
  delay?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        const items = el.querySelectorAll(selector);
        if (!items.length) return;
        gsap.fromTo(
          items,
          { opacity: 0, y },
          {
            opacity: 1,
            y: 0,
            duration: 0.36,
            stagger,
            delay,
            ease: "power3.out",
            clearProps: "transform",
          }
        );
      }, el);
      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [selector, y, stagger, delay]);

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  9. PageTransition — crisp asymmetric entrance for route pages             */
/* -------------------------------------------------------------------------- */

export function PageTransition({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
      transition={{ duration: 0.22, ease: SWISS_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
