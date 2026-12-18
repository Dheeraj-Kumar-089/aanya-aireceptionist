import { useEffect, useState, type FormEvent } from "react";
import { Scale, Ruler } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Baseline = { height_cm: number | null; starting_weight_kg: number | null };
export function ClientBaselineEditor({ userId, height, weight, onSaved }: { userId: string; height: number | null; weight: number | null; onSaved: () => void }) {
  const [values, setValues] = useState({ height_cm: height?.toString() ?? "", starting_weight_kg: weight?.toString() ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => setValues({ height_cm: height?.toString() ?? "", starting_weight_kg: weight?.toString() ?? "" }), [height, weight]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    const baseline: Baseline = { height_cm: values.height_cm ? Number(values.height_cm) : null, starting_weight_kg: values.starting_weight_kg ? Number(values.starting_weight_kg) : null };
    const { error: saveError } = await supabase.from("profiles").update(baseline).eq("id", userId);
    setBusy(false);
    if (saveError) setError(saveError.message);
    else { setNotice("Your current height and weight baseline has been saved."); toast.success("Measurements saved."); onSaved(); }
  };
  return <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7"><h2 className="section-title">My current measurements</h2><p className="mt-1 text-sm text-slate-500">Save your current baseline. Your Metrics Team can view these measurements and enter derived results separately.</p><form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2"><label className="field-label"><span className="mb-1 flex items-center gap-2"><Ruler size={16}/> Height (cm)</span><input type="number" min="1" step="0.1" value={values.height_cm} onChange={event=>setValues({...values,height_cm:event.target.value})} className="field-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" onWheel={(event) => event.currentTarget.blur()} placeholder="e.g. 168"/></label><label className="field-label"><span className="mb-1 flex items-center gap-2"><Scale size={16}/> Weight (kg)</span><input type="number" min="1" step="0.1" value={values.starting_weight_kg} onChange={event=>setValues({...values,starting_weight_kg:event.target.value})} className="field-input [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" onWheel={(event) => event.currentTarget.blur()} placeholder="e.g. 64"/></label>{error&&<p role="alert" className="sm:col-span-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="sm:col-span-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}<button disabled={busy} className="primary-button sm:col-span-2">{busy?"Saving measurements…":"Save baseline measurements"}</button></form></section>;
}