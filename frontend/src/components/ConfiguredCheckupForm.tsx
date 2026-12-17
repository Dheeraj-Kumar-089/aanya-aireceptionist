import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { deduplicateMetrics } from "@/components/metricParameters";

export type MetricParameter = { key: string; name: string; unit?: string; mode: "manual" | "computed"; formula?: string | null; assigned_role?: string | null; kind?: "input" | "derived"; base?: boolean };
type FieldValues = Record<string, string>;

export function ConfiguredCheckupForm({ userId, organizationId, parameters, onSaved }: { userId: string; organizationId: string; parameters: MetricParameter[]; onSaved: () => void }) {
  const directMetrics = deduplicateMetrics(parameters.filter(parameter => parameter.mode === "manual" && parameter.assigned_role === "Client" && parameter.key !== "height_cm" && parameter.key !== "weight_kg" && parameter.kind !== "derived"));
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [values, setValues] = useState<FieldValues>({});
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const changeMetric = (key: string, value: string) => {
    if (key === "blood_pressure" ? !/^\d*(?:\/\d*)?$/.test(value) : value !== "" && !/^\d*(\.\d*)?$/.test(value)) return;
    setValues(previous => ({ ...previous, [key]: value }));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const metricValues: Record<string, number | string> = {};
    for (const parameter of directMetrics) {
      const raw = values[parameter.key]?.trim();
      if (!raw) continue;
      if (parameter.key !== "blood_pressure" && (!Number.isFinite(Number(raw)) || Number(raw) < 0)) {
        setError(`${parameter.name} must be a non-negative number.`);
        return;
      }
      metricValues[parameter.key] = parameter.key === "blood_pressure" ? raw : Number(raw);
    }
    if (!Object.keys(metricValues).length) {
      setError("Enter at least one metric enabled by your organization.");
      return;
    }

    const payload: Record<string, unknown> = {
      user_id: userId,
      organization_id: organizationId,
      recorded_date: date,
      metric_values: metricValues,
      notes: notes.trim() || null,
    };
    if (typeof metricValues.weight_kg === "number") payload.weight_kg = metricValues.weight_kg;
    if (typeof metricValues.height_cm === "number") payload.height_cm = metricValues.height_cm;
    if (typeof metricValues.blood_pressure === "string") payload.blood_pressure = metricValues.blood_pressure;
    if (typeof metricValues.sugar_level === "number") payload.sugar_level = metricValues.sugar_level;

    setBusy(true);
    const { error: saveError } = await supabase.from("health_metrics").insert(payload);
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setValues({});
    setNotes("");
    toast.success("Checkup saved.");
    onSaved();
  };

  return <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2">
    <label className="field-label sm:col-span-2">Checkup date<input required type="date" value={date} onChange={event => setDate(event.target.value)} className="field-input" /></label>
    {directMetrics.map(parameter => <label key={parameter.key} className="field-label">{parameter.name}{parameter.unit ? ` (${parameter.unit})` : ""}<input type="text" inputMode="decimal" className="field-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" value={values[parameter.key] ?? ""} onChange={event => changeMetric(parameter.key, event.target.value)} placeholder={`Enter ${parameter.name.toLowerCase()}`} /></label>)}
    <label className="field-label sm:col-span-2">Notes<textarea rows={3} value={notes} onChange={event => setNotes(event.target.value)} className="field-input" placeholder="Optional notes" /></label>
    {error && <p role="alert" className="sm:col-span-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <button disabled={busy} className="primary-button sm:col-span-2">{busy ? "Saving…" : "Save checkup"}</button>
  </form>;
}
