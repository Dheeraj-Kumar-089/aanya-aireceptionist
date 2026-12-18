import { useCallback, useEffect, useState } from "react";
import { Check, PackageCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Order = { id: string; product_name: string; amount: number; upi_transaction_ref: string | null; status: string; created_at: string; confirmed_at: string | null; delivered_at: string | null };
const milestones = [
  { status: "pending_verification", label: "Payment Submitted", color: "amber" },
  { status: "confirmed", label: "Order Confirmed", color: "sky" },
  { status: "delivered", label: "Order Delivered", color: "emerald" },
] as const;
const statusStyle: Record<string, string> = { pending_verification: "bg-amber-100 text-amber-950", confirmed: "bg-sky-100 text-sky-950", delivered: "bg-emerald-100 text-emerald-950", cancelled: "bg-rose-100 text-rose-950" };
const progress = (status: string) => status === "delivered" ? 2 : status === "confirmed" ? 1 : status === "pending_verification" ? 0 : -1;
const money = (amount: number) => Number(amount).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export function ClientOrdersTracking({ userId }: { userId: string }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("product_orders").select("id,product_name,amount,upi_transaction_ref,status,created_at,confirmed_at,delivered_at").eq("client_id", userId).order("created_at", { ascending: false });
    if (loadError) { setError(loadError.message); return; }
    setOrders((data ?? []) as Order[]); setError("");
  }, [userId]);
  useEffect(() => {
    void load();
    const channel = supabase.channel(`product-order-tracking-${userId}`).on("postgres_changes", { event: "*", schema: "public", table: "product_orders", filter: `client_id=eq.${userId}` }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, userId]);

  return <div className="space-y-6">
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 font-semibold text-rose-900">{error}</p>}
    <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm sm:p-7"><div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-xl bg-sky-100 text-sky-900"><PackageCheck size={22}/></span><div><h2 className="text-2xl font-extrabold text-slate-950">Active Orders &amp; Live Status Tracker</h2><p className="mt-1 text-base text-slate-700">Follow each order from payment submission through delivery.</p></div></div>
      <div className="mt-5 space-y-4">{orders.filter(order => order.status !== "delivered" && order.status !== "cancelled").map(order => { const current = progress(order.status); return <article key={order.id} className="rounded-2xl border border-slate-200 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-xl font-extrabold text-slate-950">{order.product_name}</h3><p className="mt-1 text-base text-slate-700">{money(Number(order.amount))} · {new Date(order.created_at).toLocaleDateString()}</p>{order.upi_transaction_ref && <p className="mt-1 text-sm font-semibold text-slate-700">UPI reference: {order.upi_transaction_ref}</p>}</div><span className={`rounded-full px-3 py-1.5 text-sm font-extrabold capitalize ${statusStyle[order.status] ?? "bg-slate-100 text-slate-900"}`}>{order.status.replaceAll("_", " ")}</span></div>
        <ol aria-label={`Order progress: ${order.product_name}`} className="mt-5 grid gap-3 sm:grid-cols-3">{milestones.map((step, index) => { const done = current >= index; const date = index === 1 ? order.confirmed_at : index === 2 ? order.delivered_at : order.created_at; return <li key={step.status} className={`rounded-xl border p-3 ${done ? step.color === "amber" ? "border-amber-300 bg-amber-50" : step.color === "sky" ? "border-sky-300 bg-sky-50" : "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}><span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-extrabold ${done ? step.color === "amber" ? "bg-amber-500 text-white" : step.color === "sky" ? "bg-sky-700 text-white" : "bg-emerald-700 text-white" : "bg-slate-200 text-slate-700"}`}>{done ? <Check size={17}/> : index + 1}</span><p className="mt-2 font-bold text-slate-900">{step.label}</p>{done && date && <p className="mt-1 text-sm text-slate-700">{index === 1 ? "Confirmed" : index === 2 ? "Delivered" : "Submitted"} {new Date(date).toLocaleString()}</p>}</li>; })}</ol>
      </article>; })}{!orders.some(order => !["delivered", "cancelled"].includes(order.status)) && <p className="rounded-xl bg-slate-50 p-4 text-base text-slate-700">No active orders right now.</p>}</div>
    </section>
    <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-7"><h2 className="text-2xl font-extrabold text-slate-950">Complete Order History</h2><p className="mt-1 text-base text-slate-700">All current and previous orders with payment references and status.</p><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[680px] border-collapse text-left"><thead><tr className="border-b border-slate-200 text-sm font-extrabold text-slate-800"><th className="px-3 py-3">Order Date</th><th className="px-3 py-3">Product Name</th><th className="px-3 py-3">Amount</th><th className="px-3 py-3">UPI Reference ID</th><th className="px-3 py-3">Current Status</th></tr></thead><tbody>{orders.map(order=><tr key={order.id} className="border-b border-slate-100 text-base text-slate-800"><td className="px-3 py-4">{new Date(order.created_at).toLocaleDateString()}</td><td className="px-3 py-4 font-bold">{order.product_name}</td><td className="px-3 py-4">{money(Number(order.amount))}</td><td className="px-3 py-4">{order.upi_transaction_ref ?? "—"}</td><td className="px-3 py-4"><span className={`inline-flex rounded-full px-3 py-1.5 text-sm font-extrabold capitalize ${statusStyle[order.status] ?? "bg-slate-100 text-slate-900"}`}>{order.status.replaceAll("_", " ")}</span></td></tr>)}</tbody></table>{!orders.length && <p className="rounded-xl bg-slate-50 p-4 text-base text-slate-700">Your orders will appear here after you submit a purchase.</p>}</div></section>
  </div>;
}
