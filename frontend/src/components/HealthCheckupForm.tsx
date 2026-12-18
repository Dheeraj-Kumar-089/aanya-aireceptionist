import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function HealthCheckupForm({ userId, onSaved }: { userId: string; onSaved: () => void }) {
  const [form, setForm] = useState({ recorded_date:new Date().toISOString().slice(0,10), weight_kg:"", height_cm:"", blood_pressure:"", sugar_level:"", notes:"" });
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({...form, [key]:event.target.value});
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(""); setBusy(true);
    const { error: insertError } = await supabase.from("health_metrics").insert({ user_id:userId, recorded_date:form.recorded_date, weight_kg:Number(form.weight_kg), height_cm:form.height_cm ? Number(form.height_cm) : null, blood_pressure:form.blood_pressure || null, sugar_level:form.sugar_level ? Number(form.sugar_level) : null, notes:form.notes || null });
    setBusy(false);
    if (insertError) { setError(insertError.message); return; }
    setForm({...form, weight_kg:"", blood_pressure:"", sugar_level:"", notes:""}); onSaved();
  };
  return <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="field-label">Date<input required type="date" value={form.recorded_date} onChange={set("recorded_date")} className="field-input" /></label>
    <label className="field-label">Weight (kg)<input required type="number" min="1" step="0.1" value={form.weight_kg} onChange={set("weight_kg")} className="field-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" onWheel={(event) => event.currentTarget.blur()} /></label>
        <label className="field-label">Height (cm)<input type="number" min="1" step="0.1" value={form.height_cm} onChange={set("height_cm")} className="field-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" onWheel={(event) => event.currentTarget.blur()} /></label>
        <label className="field-label">Blood pressure<input placeholder="120/80" value={form.blood_pressure} onChange={set("blood_pressure")} className="field-input" /></label>
        <label className="field-label">Blood sugar (mg/dL)<input type="number" min="0" step="0.1" value={form.sugar_level} onChange={set("sugar_level")} className="field-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" onWheel={(event) => event.currentTarget.blur()} /></label>
    <label className="field-label">Notes<input value={form.notes} onChange={set("notes")} className="field-input" /></label>
    {error && <p role="alert" className="sm:col-span-2 text-sm text-red-700">{error}</p>}
    <button disabled={busy} className="primary-button sm:col-span-2">{busy ? "Saving…" : "Save checkup"}</button>
  </form>;
}
