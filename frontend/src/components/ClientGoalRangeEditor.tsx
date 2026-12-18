import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { MetricParameter } from "@/components/ConfiguredCheckupForm";
import { MetricValuesTable } from "@/components/MetricValuesTable";
import { deduplicateMetrics } from "@/components/metricParameters";
import type { ClientMetricGoal } from "@/components/HealthGoalTracker";

const empty = { current_value: "" };
type SavedGoal = ClientMetricGoal;

export function ClientGoalRangeEditor({ organizationId, clientId, canEdit = false }: { organizationId: string; clientId: string; canEdit?: boolean }) {
  const [parameters, setParameters] = useState<MetricParameter[]>([]);
  const [goals, setGoals] = useState<ClientMetricGoal[]>([]);
  const [values, setValues] = useState<Record<string, typeof empty>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const [configResult, goalResult] = await Promise.all([
        supabase.from("organization_metric_configs").select("parameters").eq("organization_id", organizationId).maybeSingle(),
        supabase.from("client_metric_goals").select("metric_key,current_value,normal_min,normal_max,updated_at").eq("organization_id", organizationId).eq("client_user_id", clientId),
      ]);
      if (!active) return;
      const loadError = configResult.error || goalResult.error;
      if (loadError) setError(loadError.message);
      const configured = deduplicateMetrics(((configResult.data?.parameters ?? []) as MetricParameter[]).filter((item) => item.key.toLowerCase().trim() !== "height_cm" && item.key.toLowerCase().trim() !== "target_weight_kg"));
      setParameters(configured);
      const savedGoals = (goalResult.data ?? []) as SavedGoal[];
      setGoals(savedGoals);
      const formValues: Record<string, typeof empty> = {};
      for (const parameter of configured) {
        const saved = savedGoals.find((goal) => goal.metric_key.toLowerCase().trim() === parameter.key.toLowerCase().trim());
        formValues[parameter.key] = { current_value: saved?.current_value?.toString() ?? "" };
      }
      setValues(formValues);
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [organizationId, clientId]);

  const changeValue = (metricKey: string, value: string) => {
    if (value !== "" && !/^\d*(\.\d*)?$/.test(value)) return;
    setValues(previous => ({ ...previous, [metricKey]: { current_value: value } }));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const historyRows: { organization_id: string; user_id: string; metric_key: string; value: number }[] = [];
    const updatedGoals: ClientMetricGoal[] = [];
    for (const parameter of parameters) {
      const value = values[parameter.key]?.current_value ?? "";
      if (value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        setSaving(false);
        setError(`Enter a non-negative number for ${parameter.name}.`);
        return;
      }
      const prior = goals.find(goal => goal.metric_key.toLowerCase().trim() === parameter.key.toLowerCase().trim());
      const metricKey = prior?.metric_key ?? parameter.key;
      const currentValue = value === "" ? null : Number(value);
      const request = currentValue !== null
        ? supabase.from("client_metric_goals").upsert({
            organization_id: organizationId,
            client_user_id: clientId,
            metric_key: metricKey,
            current_value: currentValue,
            normal_min: null,
            normal_max: null,
          }, { onConflict: "organization_id,client_user_id,metric_key" })
        : supabase.from("client_metric_goals").delete().eq("organization_id", organizationId).eq("client_user_id", clientId).eq("metric_key", metricKey);
      const { error: saveError } = await request;
      if (saveError) {
        setSaving(false);
        setError(saveError.message);
        return;
      }
      if (currentValue !== null && currentValue !== (prior?.current_value ?? null)) {
        historyRows.push({ organization_id: organizationId, user_id: clientId, metric_key: metricKey, value: currentValue });
      }
      if (currentValue !== null) updatedGoals.push({ metric_key: metricKey, current_value: currentValue, normal_min: null, normal_max: null, updated_at: new Date().toISOString() });
    }
    if (historyRows.length) {
      const { error: historyError } = await supabase.from("client_metric_trends").insert(historyRows);
      if (historyError) {
        setSaving(false);
        setError(historyError.message);
        return;
      }
    }
    setGoals(updatedGoals);
    setSaving(false);
    setNotice("Current values saved.");
  };

  return <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-6">
    <div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700">Personalized care</p><h3 className="mt-1 text-lg font-extrabold text-slate-900">Current measurements</h3><p className="mt-1 text-sm text-slate-600">{canEdit ? "Enter the client’s current reading for each configured measurement." : "Read-only view of this client’s current measurements."}</p></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {loading ? <p className="mt-4 text-sm text-slate-500">Loading configured measurements…</p> : !parameters.length ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No eligible health parameters are configured for this organization.</p> : canEdit ? <form onSubmit={save} className="mt-4 space-y-3">
      {parameters.map(parameter => <div key={parameter.key} className="rounded-xl bg-[#f7faf8] p-4">
        <label className="field-label">{parameter.name}{parameter.unit ? ` (${parameter.unit})` : ""}<input type="text" inputMode="decimal" className="field-input mt-1" value={values[parameter.key]?.current_value ?? ""} onChange={event => changeValue(parameter.key, event.target.value)} placeholder="Enter current value" /></label>
      </div>)}
      <button disabled={saving} className="primary-button">{saving ? "Saving values…" : "Save Current Values"}</button>
    </form> : <div className="mt-4"><MetricValuesTable parameters={parameters} goals={goals} /></div>}
  </section>;
}
