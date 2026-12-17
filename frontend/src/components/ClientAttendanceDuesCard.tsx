import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarDays, CircleDollarSign, CreditCard, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Props = { userId: string; organizationId: string };
type Payment = { id: string; present_days: number; daily_fee_amount: number; amount: number; utr_number: string; status: string; created_at: string };
const money = (amount: number) => amount.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export function ClientAttendanceDuesCard({ userId, organizationId }: Props) {
  const [presentDays, setPresentDays] = useState(0);
  const [dailyRate, setDailyRate] = useState(50);
  const [upiId, setUpiId] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [payments, setPayments] = useState<Payment[]>([]);
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [attendanceRes, billingRes, organizationRes, paymentsRes] = await Promise.all([
      supabase.from("client_attendance").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("client_id", userId).eq("status", "present").lte("attendance_date", today),
      supabase.from("organization_billing_settings").select("daily_fee_amount").eq("organization_id", organizationId).maybeSingle(),
      supabase.from("organizations").select("name,upi_id").eq("id", organizationId).single(),
      supabase.from("attendance_dues_payments").select("id,present_days,daily_fee_amount,amount,utr_number,status,created_at").eq("organization_id", organizationId).eq("client_id", userId).order("created_at", { ascending: false }),
    ]);
    const failed = attendanceRes.error ?? billingRes.error ?? organizationRes.error ?? paymentsRes.error;
    if (failed) { setError(failed.message); return; }
    setPresentDays(attendanceRes.count ?? 0);
    setDailyRate(Number(billingRes.data?.daily_fee_amount ?? 50));
    setUpiId(organizationRes.data.upi_id ?? "");
    setOrganizationName(organizationRes.data.name ?? "");
    setPayments((paymentsRes.data ?? []) as Payment[]);
    setError("");
  }, [organizationId, userId]);

  useEffect(() => { void load(); }, [load]);

  const amountDue = presentDays * dailyRate;
  const paymentLink = upiId && amountDue > 0 ? `upi://pay?${new URLSearchParams({ pa: upiId, pn: organizationName, am: amountDue.toFixed(2), cu: "INR", tn: "Attendance dues" }).toString()}` : "";

  const submitPayment = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{12}$/.test(utr) || !presentDays || !dailyRate || !upiId) return;
    setBusy(true);
    setError("");
    const { error: saveError } = await supabase.from("attendance_dues_payments").insert({ organization_id: organizationId, client_id: userId, present_days: presentDays, daily_fee_amount: dailyRate, amount: amountDue, utr_number: utr });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else { setUtr(""); toast.success("Payment reference submitted for verification."); await load(); }
  };

  return <section aria-labelledby="attendance-dues-title" className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><CalendarDays size={21}/></span><div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Organization account</p><h2 id="attendance-dues-title" className="mt-1 text-xl font-extrabold text-slate-950">Attendance &amp; Dues</h2><p className="mt-1 text-sm text-slate-600">Your total attendance to date and calculated dues.</p></div></div>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-900"><CircleDollarSign size={16}/>{money(dailyRate)} / present day</span>
    </div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <article className="mt-5 grid gap-4 rounded-2xl bg-emerald-50 p-5 md:grid-cols-2 md:p-6">
      <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-900">Total days present till now</p><p className="mt-2 text-3xl font-extrabold text-slate-950">{presentDays}</p></div>
      <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-900">Total due</p><p className="mt-2 text-3xl font-extrabold text-emerald-900">{money(amountDue)}</p><p className="mt-1 text-sm text-slate-700">{presentDays} present days × {money(dailyRate)}</p></div>
    </article>
    <div className="mt-4 rounded-xl border border-slate-200 p-4">
      <p className="font-bold text-slate-900">{organizationName || "Your organization"} · UPI payment</p>
      {upiId ? <p className="mt-1 text-sm text-slate-700">UPI ID: <span className="font-semibold">{upiId}</span></p> : <p className="mt-1 text-sm text-slate-600">Your organization has not configured a UPI ID yet.</p>}
      {paymentLink ? <a href={paymentLink} className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-emerald-800"><CreditCard size={18}/>Pay {money(amountDue)} via UPI</a> : <p className="mt-3 text-sm text-slate-600">{amountDue === 0 ? "No dues to pay." : "UPI payment is unavailable."}</p>}
      {amountDue > 0 && upiId && <form onSubmit={submitPayment} className="mt-4 space-y-3 border-t border-slate-200 pt-4">
        <p className="text-sm leading-6 text-slate-700">After paying with UPI, submit the 12-digit UTR reference. Your organization will verify it and update the payment status.</p>
        <label className="field-label block">12-digit UTR transaction ID<input required inputMode="numeric" autoComplete="off" maxLength={12} pattern="[0-9]{12}" value={utr} onChange={event => setUtr(event.target.value.replace(/\D/g, "").slice(0, 12))} className="field-input mt-1 tracking-[.18em]" placeholder="Enter UTR"/></label>
        <button disabled={busy || utr.length !== 12} className="primary-button inline-flex items-center gap-2"><ShieldCheck size={17}/>{busy ? "Submitting…" : "Submit payment for verification"}</button>
      </form>}
    </div>
    <section className="mt-5" aria-label="Payment reference history"><h3 className="font-extrabold text-slate-950">Payment reference history</h3>{payments.length ? <div className="mt-3 space-y-2">{payments.map(payment=><article key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"><div><p className="text-sm font-bold text-slate-900">{money(Number(payment.amount))} · UTR {payment.utr_number}</p><p className="text-xs text-slate-600">{payment.present_days} present days · {new Date(payment.created_at).toLocaleDateString()}</p></div><span className={`rounded-full px-3 py-1 text-xs font-extrabold capitalize ${payment.status === "verified" ? "bg-emerald-100 text-emerald-900" : payment.status === "rejected" ? "bg-rose-100 text-rose-900" : "bg-amber-100 text-amber-950"}`}>{payment.status.replaceAll("_", " ")}</span></article>)}</div> : <p className="mt-2 text-sm text-slate-600">No payment references submitted yet.</p>}</section>
  </section>;
}
