import { useMemo } from "react";
import type { MetricParameter } from "@/components/ConfiguredCheckupForm";
import { deduplicateMetrics } from "@/components/metricParameters";

export type ClientMetricGoal = {
  metric_key: string;
  normal_min: number | null;
  normal_max: number | null;
  current_value?: number | null;
  updated_at?: string;
};

export type MetricTrendPoint = {
  metric_key: string;
  value: number;
  recorded_at: string;
};

type MetricCheckup = {
  recorded_date?: string;
  created_at?: string;
  weight_kg?: number | null;
  metric_values?: Record<string, number | string | null>;
};

const normalizeKey = (key: string) => key.toLowerCase().trim();
const preferredOrder = ["weight_kg", "weight", "fat", "fat_percent", "body_fat", "vfa", "muscle", "body_age", "rm", "resting_metabolism", "bmi"];
const standardWidths: Record<string, number> = { weight: 12, fat: 11, vfa: 10, muscle: 12, bodyAge: 13, rm: 12, bmi: 13 };

function metricKind(key: string, name: string) {
  const normalized = normalizeKey(key);
  const label = normalizeKey(name);
  if (normalized.includes("weight") || label.includes("weight")) return "weight";
  if (normalized.includes("fat") || label.includes("fat")) return "fat";
  if (normalized.includes("vfa") || label.includes("vfa")) return "vfa";
  if (normalized.includes("muscle") || label.includes("muscle")) return "muscle";
  if (normalized.includes("body_age") || normalized.includes("body age") || label.includes("body age")) return "bodyAge";
  if (["rm", "r:m", "r_m"].includes(normalized) || label.includes("resting metabolism") || label.includes("r:m")) return "rm";
  if (normalized === "bmi" || label === "bmi") return "bmi";
  return null;
}

function metricOrder(key: string, name: string) {
  const kind = metricKind(key, name);
  if (kind) return ["weight", "fat", "vfa", "muscle", "bodyAge", "rm", "bmi"].indexOf(kind);
  const index = preferredOrder.indexOf(normalizeKey(key));
  return index === -1 ? preferredOrder.length : index;
}

function formatValue(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Number(numeric.toFixed(1)).toString() : String(value);
}

function dateKey(value: string | undefined) {
  if (!value) return null;
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  return match?.[0] ?? null;
}

function formatDate(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function HealthGoalTracker({ parameters, currentValues, goals, trends, checkups = [], currentRecordedAt }: {
  parameters: MetricParameter[];
  currentValues: Record<string, number | string | null>;
  goals: ClientMetricGoal[];
  trends: MetricTrendPoint[];
  checkups?: MetricCheckup[];
  currentRecordedAt?: string;
}) {
  const tracked = useMemo(() => deduplicateMetrics(parameters
    .filter(parameter => normalizeKey(parameter.key) !== "height_cm" && normalizeKey(parameter.key) !== "target_weight_kg")
    .sort((a, b) => metricOrder(a.key, a.name) - metricOrder(b.key, b.name))), [parameters]);
  const normalizedCurrentValues = useMemo(() => Object.fromEntries(Object.entries(currentValues).map(([key, value]) => [normalizeKey(key), value])), [currentValues]);
  const valuesByDate = useMemo(() => {
    const grouped = new Map<string, Map<string, number | string>>();
    const put = (date: string | null, key: string, value: number | string | null | undefined) => {
      if (!date || value === null || value === undefined || value === "") return;
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return;
      if (!grouped.has(date)) grouped.set(date, new Map());
      grouped.get(date)!.set(normalizeKey(key), numeric);
    };

    checkups.forEach(checkup => {
      const date = dateKey(checkup.recorded_date ?? checkup.created_at);
      Object.entries(checkup.metric_values ?? {}).forEach(([key, value]) => put(date, key, value));
      put(date, "weight_kg", checkup.weight_kg);
    });
    trends.forEach(point => put(dateKey(point.recorded_at), point.metric_key, point.value));

    const latestCheckupDate = [...grouped.keys()].sort().slice(-1)[0];
    const fallbackDate = dateKey(currentRecordedAt) ?? latestCheckupDate ?? new Date().toISOString().slice(0, 10);
    const height = Number(normalizedCurrentValues.height_cm);
    const weight = Number(normalizedCurrentValues.weight_kg);
    const computedBmi = height > 0 && weight > 0 ? weight / ((height / 100) ** 2) : null;
    tracked.forEach(parameter => {
      const key = normalizeKey(parameter.key);
      const goal = goals.find(item => normalizeKey(item.metric_key) === key);
      const current = goal?.current_value ?? (key === "bmi" ? computedBmi ?? normalizedCurrentValues.bmi : normalizedCurrentValues[key]);
      if (![...grouped.values()].some(values => values.has(key))) put(fallbackDate, parameter.key, current);
    });
    return grouped;
  }, [checkups, trends, tracked, goals, normalizedCurrentValues, currentRecordedAt]);

  if (!tracked.length) return null;
  const dates = [...valuesByDate.keys()].sort((a, b) => b.localeCompare(a));
  const latestDate = dates[0];
  const metricWidthWeights = tracked.map(parameter => standardWidths[metricKind(parameter.key, parameter.name) ?? ""] ?? 12);
  const totalMetricWidthWeight = metricWidthWeights.reduce((sum, width) => sum + width, 0);

  return <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="health-goal-title">
    <div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700">Small steps, real progress</p><h2 id="health-goal-title" className="section-title mt-1">Body Composition Checkup Log</h2><p className="mt-1 text-sm text-slate-600">Review your configured measurements by checkup date, newest first.</p></div>
    <div className="mt-5 max-h-[380px] overflow-x-hidden overflow-y-auto rounded-2xl border border-emerald-200 bg-white shadow-sm">
      <table className="w-full table-fixed border-collapse text-center text-sm sm:text-base">
        <colgroup>
          <col style={{ width: "17%" }} />
          {tracked.map(parameter => {
            const weight = standardWidths[metricKind(parameter.key, parameter.name) ?? ""] ?? 12;
            return <col key={parameter.key} style={{ width: `${(83 * weight) / totalMetricWidthWeight}%` }} />;
          })}
        </colgroup>
        <thead className="sticky top-0 z-10">
          <tr className="bg-emerald-50">
            <th scope="col" className="border-b border-emerald-200 px-1.5 py-3 text-center text-xs font-extrabold uppercase tracking-wide text-slate-900 sm:text-sm">Date</th>
            {tracked.map(parameter => {
              const kind = metricKind(parameter.key, parameter.name);
              const header = kind === "weight" ? "Weight" : kind === "fat" ? "Fat%" : kind === "vfa" ? "VFA" : kind === "muscle" ? "Muscle" : kind === "bodyAge" ? "Body Age" : kind === "rm" ? "R:M" : kind === "bmi" ? "BMI" : parameter.name;
              const unit = kind === "weight" ? parameter.unit ?? "kg" : kind === "bmi" ? parameter.unit ?? "kg/m²" : kind === "fat" && ["%", "percent"].includes(normalizeKey(parameter.unit ?? "")) ? undefined : parameter.unit;
              return <th scope="col" key={parameter.key} className="break-words border-b border-emerald-200 px-1.5 py-3 text-center text-xs font-extrabold uppercase leading-tight tracking-wide text-slate-900 sm:text-sm">
                {kind === "bodyAge" ? <span className="block">BODY<br />AGE</span> : header}
                {unit && <span className="mt-0.5 block text-[10px] font-semibold normal-case tracking-normal text-slate-600 sm:text-xs">({unit})</span>}
              </th>;
            })}
          </tr>
        </thead>
        <tbody>
          {dates.map(date => <tr key={date} className={`${date === latestDate ? "bg-emerald-50/40" : "bg-white"} hover:bg-emerald-50/70`}>
            <th scope="row" className={`border-b border-emerald-100 px-1.5 py-3 text-center text-xs text-slate-900 sm:text-sm ${date === latestDate ? "font-bold" : "font-semibold"}`}>{formatDate(date)}</th>
            {tracked.map(parameter => <td key={parameter.key} className={`border-b border-emerald-100 px-1.5 py-3 text-center text-sm text-slate-900 sm:text-base ${date === latestDate ? "font-bold" : "font-semibold"}`}>{formatValue(valuesByDate.get(date)?.get(normalizeKey(parameter.key)))}</td>)}
          </tr>)}
          {!dates.length && <tr><td colSpan={tracked.length + 1} className="px-1.5 py-6 text-center text-sm font-medium text-slate-600">No checkup history is available yet.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
