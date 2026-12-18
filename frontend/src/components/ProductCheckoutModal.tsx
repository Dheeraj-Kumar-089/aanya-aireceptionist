import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type OrganizationPayment = { name: string; upi_id: string | null };

export function ProductCheckoutModal({ userId, organizationId, itemName, itemAmount, onClose, onOrderPlaced }: { userId: string; organizationId: string; itemName: string; itemAmount: number; onClose: () => void; onOrderPlaced?: () => void }) {
  const [name, setName] = useState(itemName);
  const [amount, setAmount] = useState(itemAmount);
  const [utr, setUtr] = useState("");
  const [organization, setOrganization] = useState<OrganizationPayment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.from("organizations").select("name,upi_id").eq("id", organizationId).single().then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setError(loadError.message);
      else setOrganization(data as OrganizationPayment);
    });
    return () => { active = false; };
  }, [organizationId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !organization?.upi_id || !Number.isFinite(amount) || amount <= 0 || !/^\d{12}$/.test(utr)) return;
    setBusy(true); setError("");
    const { error: saveError } = await supabase.from("product_orders").insert({ organization_id: organizationId, client_id: userId, product_name: name.trim(), amount, upi_transaction_ref: utr, status: "pending_verification" });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setSubmitted(true);
    toast.success("Payment submitted! Track your order status in Orders & Tracking.");
    onOrderPlaced?.();
  };

  const upiUrl = organization?.upi_id ? `upi://pay?pa=${encodeURIComponent(organization.upi_id)}&pn=${encodeURIComponent(organization.name)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(name)}` : "";
  const qrUrl = upiUrl ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiUrl)}` : "";

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))]" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="checkout-title" className="my-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[.16em] text-emerald-800">Direct UPI checkout</p><h2 id="checkout-title" className="mt-1 text-2xl font-extrabold text-slate-950">Buy {name || "recommended item"}</h2></div><button type="button" onClick={onClose} aria-label="Close checkout" className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-slate-100"><X size={20}/></button></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-900">{error}</p>}
      {submitted ? <div role="status" className="mt-5 rounded-2xl bg-emerald-50 p-5 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700"/><p className="mt-3 text-lg font-extrabold text-emerald-950">Payment submitted!</p><p className="mt-1 text-sm font-semibold text-emerald-900">Track your order status in Orders &amp; Tracking.</p><button type="button" onClick={onClose} className="mt-4 min-h-11 w-full rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800">View in Orders &amp; Tracking</button></div> : <form onSubmit={submit} className="mt-5 space-y-4">
        <label className="block text-sm font-bold text-slate-800">Item name<input required maxLength={180} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base" value={name} onChange={event => setName(event.target.value)}/></label>
        <label className="block text-sm font-bold text-slate-800">Amount (₹)<input required type="number" min="0.01" step="0.01" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base" value={amount || ""} onChange={event => setAmount(Number(event.target.value))}/></label>
        {organization?.upi_id ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center"><p className="font-bold text-emerald-950">Pay ₹{Number(amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })} to {organization.upi_id}</p><div className="mt-3 flex flex-col items-center gap-3 sm:flex-row sm:justify-center"><img src={qrUrl} alt={`UPI QR code for ${organization.upi_id}`} className="h-40 w-40 rounded-xl border border-white bg-white p-2"/><a href={upiUrl} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800 sm:w-auto">Open UPI app</a></div></div> : <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950">{organization ? "Your organization has not configured a UPI ID yet." : "Loading organization payment details…"}</p>}
        <label className="block text-sm font-bold text-slate-800">12-digit UPI transaction reference<input required inputMode="numeric" autoComplete="off" maxLength={12} pattern="[0-9]{12}" value={utr} onChange={event => setUtr(event.target.value.replace(/\D/g, "").slice(0, 12))} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-4 tracking-[.18em]" placeholder="Enter UTR"/></label>
        <button disabled={busy || !organization?.upi_id || amount <= 0} className="min-h-12 w-full rounded-xl bg-emerald-700 px-5 py-3 font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50">{busy ? "Submitting…" : "I’ve paid — Submit payment reference"}</button>
      </form>}
    </section>
  </div>;
}
