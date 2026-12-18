import { useEffect, useState } from "react";
import { PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Order = { id: string; client_id: string; product_name: string; status: string; amount: number; created_at: string; confirmed_at: string | null; delivered_at: string | null; upi_transaction_ref: string | null; client_name: string };
type DuesPayment = { id: string; client_id: string; present_days: number; daily_fee_amount: number; amount: number; utr_number: string; status: string; created_at: string; client_name: string };

export function OrganizationOrdersPanel({ organizationId }: { organizationId: string }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [duesPayments, setDuesPayments] = useState<DuesPayment[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!organizationId) return;
    let active = true;
    const load = async () => {
      const [orderResult, paymentResult] = await Promise.all([
        supabase.from("product_orders").select("id,client_id,product_name,status,amount,created_at,confirmed_at,delivered_at,upi_transaction_ref").eq("organization_id", organizationId).order("created_at", { ascending: false }),
        supabase.from("attendance_dues_payments").select("id,client_id,present_days,daily_fee_amount,amount,utr_number,status,created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }),
      ]);
      if (orderResult.error || paymentResult.error) { if (active) setError(orderResult.error?.message ?? paymentResult.error?.message ?? "Unable to load payment records."); return; }
      const rows = orderResult.data ?? [];
      const paymentRows = paymentResult.data ?? [];
      if (!rows.length && !paymentRows.length) { if (active) { setOrders([]); setDuesPayments([]); } return; }
      const ids = [...new Set([...rows.map(row => row.client_id), ...paymentRows.map(row => row.client_id)])];
      const { data: clients, error: clientError } = await supabase.from("profiles").select("id,full_name").in("id", ids);
      if (!active) return;
      if (clientError) { setError(clientError.message); return; }
      const names = new Map((clients ?? []).map(client => [client.id, client.full_name]));
      setOrders(rows.map(row => ({ ...row, client_name: names.get(row.client_id) || "Client" })) as Order[]);
      setDuesPayments(paymentRows.map(row => ({ ...row, client_name: names.get(row.client_id) || "Client" })) as DuesPayment[]);
      setError("");
    };
    void load();
    const channel = supabase.channel(`organization-orders-${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "product_orders", filter: `organization_id=eq.${organizationId}` }, () => { void load(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_dues_payments", filter: `organization_id=eq.${organizationId}` }, () => { void load(); })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [organizationId]);

  const updateStatus = async (order: Order, status: "confirmed" | "delivered") => {
    const now = new Date().toISOString();
    const { error: updateError } = await supabase.from("product_orders").update({ status, ...(status === "confirmed" ? { confirmed_at: now } : { delivered_at: now }) }).eq("id", order.id).eq("organization_id", organizationId);
    if (updateError) setError(updateError.message);
    else {
      setOrders(items => items.map(item => item.id === order.id ? { ...item, status, ...(status === "confirmed" ? { confirmed_at: now } : { delivered_at: now }) } : item));
      toast.success("Order status updated.");
    }
  };
  const verifyDuesPayment = async (payment: DuesPayment, status: "verified" | "rejected") => {
    const { error: updateError } = await supabase.from("attendance_dues_payments").update({ status, verified_at: new Date().toISOString() }).eq("id", payment.id).eq("organization_id", organizationId);
    if (updateError) setError(updateError.message);
    else { setDuesPayments(rows => rows.map(row => row.id === payment.id ? { ...row, status } : row)); toast.success(`Attendance dues payment ${status}.`); }
  };

  return <div className="mt-5 space-y-5">
    <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><PackageCheck size={19}/></span><div><h2 className="section-title">Attendance dues payment verification</h2><p className="mt-1 text-sm text-slate-600">Review client UTR references and confirm or reject dues payments.</p></div></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 space-y-3">{duesPayments.map(payment=><article key={payment.id} className="flex flex-col gap-3 rounded-xl bg-[#f6faf7] p-4 sm:flex-row sm:items-center sm:justify-between"><div><b className="block text-slate-900">{payment.client_name} · ₹{Number(payment.amount).toLocaleString("en-IN")}</b><span className="text-sm text-slate-700">{payment.present_days} days × ₹{Number(payment.daily_fee_amount).toLocaleString("en-IN")} · {new Date(payment.created_at).toLocaleDateString()}</span><span className="mt-1 block text-sm font-bold text-emerald-800">UTR: {payment.utr_number}</span></div>{payment.status === "pending_verification" ? <div className="flex gap-2"><button type="button" onClick={() => void verifyDuesPayment(payment, "verified")} className="min-h-10 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white">Verify</button><button type="button" onClick={() => void verifyDuesPayment(payment, "rejected")} className="min-h-10 rounded-lg border border-rose-300 px-3 py-2 text-sm font-bold text-rose-900">Reject</button></div> : <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold capitalize text-slate-800">{payment.status}</span>}</article>)}{!duesPayments.length && !error && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">No attendance dues payments submitted.</p>}</div>
    </section>
    <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><PackageCheck size={19}/></span><div><h2 className="section-title">Organization order queue</h2><p className="mt-1 text-sm text-slate-600">Confirm UPI payment and record delivery milestones for clients.</p></div></div>
      <div className="mt-4 space-y-3">{orders.map(order=><article key={order.id} className="flex flex-col gap-3 rounded-xl bg-[#f6faf7] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><b className="block text-slate-900">{order.product_name} · {order.client_name}</b><span className="text-sm text-slate-700">₹{Number(order.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })} · {new Date(order.created_at).toLocaleDateString()}</span>{order.upi_transaction_ref && <span className="mt-1 block text-sm font-bold text-emerald-800">UPI reference: {order.upi_transaction_ref}</span>}{order.confirmed_at && <span className="mt-1 block text-sm font-semibold text-sky-900">Confirmed {new Date(order.confirmed_at).toLocaleString()}</span>}{order.delivered_at && <span className="mt-1 block text-sm font-semibold text-emerald-900">Delivered {new Date(order.delivered_at).toLocaleString()}</span>}</div><span className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold capitalize text-slate-900">{order.status.replaceAll("_", " ")}</span></div><div className="flex flex-wrap items-center gap-2">{order.status === "pending_verification" && <button type="button" onClick={() => void updateStatus(order, "confirmed")} className="min-h-11 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-sky-800">Confirm Order</button>}{order.status === "confirmed" && <button type="button" onClick={() => void updateStatus(order, "delivered")} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-800">Mark Delivered</button>}</div></article>)}{!orders.length && !error && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">New client orders will appear here.</p>}</div>
    </section>
  </div>;
}
