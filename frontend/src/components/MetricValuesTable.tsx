import type { MetricParameter } from "@/components/ConfiguredCheckupForm";
import type { ClientMetricGoal } from "@/components/HealthGoalTracker";
import { deduplicateMetrics } from "@/components/metricParameters";

function formatValue(value: number | string | null | undefined, unit: string) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  const formatted = Number.isFinite(numeric) ? Number(numeric.toFixed(1)).toString() : String(value);
  return `${formatted}${unit ? ` ${unit}` : ""}`;
}

export function MetricValuesTable({ parameters, goals, currentValues = {} }: {
  parameters: MetricParameter[];
  goals: ClientMetricGoal[];
  currentValues?: Record<string, number | string | null>;
}) {
  const normalizeKey = (key: string) => key.toLowerCase().trim();
  const normalizedValues = Object.fromEntries(Object.entries(currentValues).map(([key, value]) => [normalizeKey(key), value]));
  const tracked = deduplicateMetrics(parameters.filter(parameter => normalizeKey(parameter.key) !== "height_cm" && normalizeKey(parameter.key) !== "target_weight_kg"));

  return <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className="w-full min-w-[480px] text-left text-base">
      <thead className="bg-emerald-50 text-slate-700">
        <tr><th className="px-4 py-3 font-bold">Measurement</th><th className="px-4 py-3 font-bold">Current Value</th></tr>
      </thead>
      <tbody>
        {tracked.map(parameter => {
          const key = normalizeKey(parameter.key);
          const goal = goals.find(item => normalizeKey(item.metric_key) === key);
          const currentRaw = goal?.current_value ?? normalizedValues[key] ?? null;
          const unit = parameter.unit ?? "";
          return <tr key={parameter.key} className="border-t border-slate-100">
            <td className="px-4 py-3 font-semibold text-slate-900">{parameter.name}{unit ? ` (${unit})` : ""}</td>
            <td className="px-4 py-3 font-medium text-slate-900">{formatValue(currentRaw, unit)}</td>
          </tr>;
        })}
        {!tracked.length && <tr><td colSpan={2} className="px-4 py-5 text-center text-slate-500">No configured measurements.</td></tr>}
      </tbody>
    </table>
  </div>;
}
