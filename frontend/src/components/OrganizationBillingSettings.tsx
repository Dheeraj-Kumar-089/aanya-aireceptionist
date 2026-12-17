import { useEffect, useState, type FormEvent } from "react";
import { BadgeIndianRupee } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function OrganizationBillingSettings({ organizationId, initialRate, onSaved }: { organizationId: string; initialRate: number; onSaved: (dailyRate: number) => void }) {
  const [rate, setRate] = useState(String(initialRate));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => setRate(String(initialRate)), [initialRate]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(rate);
    if (!Number.isFinite(amount) || amount < 0) return;
    setBusy(true);
    setNotice("");
    setError("");
    const { error: saveError } = await supabase.from("organization_billing_settings").upsert({
      organization_id: organizationId,
      daily_fee_amount: amount,
      updated_at: new Date().toISOString(),
    }, { onConflict: "organization_id" });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else {
      onSaved(amount);
      setNotice("Daily client fee saved.");
    }
  };

  return <section className="max-w-2xl rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-7">
    <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><BadgeIndianRupee size={21}/></span><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Attendance billing</p><h2 className="mt-1 text-2xl font-extrabold text-slate-950">Billing &amp; Fees</h2><p className="mt-1 text-sm leading-6 text-slate-600">Set the fee charged per client for each day marked present. Client balances update from attendance records.</p></div></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{notice}</p>}
    <form onSubmit={save} className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end">
      <label className="field-label flex-1">Daily fee per present client<input required type="number" min="0" step="0.01" inputMode="decimal" className="field-input mt-1 text-lg" value={rate} onChange={event => setRate(event.target.value)} /></label>
      <button type="submit" disabled={busy || rate === ""} className="primary-button min-h-12">{busy ? "Saving…" : "Save daily fee"}</button>
    </form>
  </section>;
}
