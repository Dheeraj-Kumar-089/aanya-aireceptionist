import { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Recommendation = { id: string; custom_instructions: string | null; timing_instruction: string | null; product: { id: string; name: string; price_inr: number; category: string | null; organization_id: string | null } };

export function ClientCareRecommendations({ userId, organizationId, onBuy }: { userId: string; organizationId: string; onBuy: (productId: string) => void }) {
  const [items, setItems] = useState<Recommendation[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await supabase.from("recommended_products").select("id,custom_instructions,timing_instruction,product:products(id,name,price_inr,category,organization_id)").eq("user_id", userId).order("created_at", { ascending: false });
      if (!active || !data) return;
      const normalized = (data as unknown as { id: string; custom_instructions: string | null; timing_instruction: string | null; product: Recommendation["product"] | Recommendation["product"][] | null }[])
        .filter(row => row.product)
        .map(row => ({ ...row, product: Array.isArray(row.product) ? row.product[0] : row.product! }))
        .filter(row => row.product && row.product.organization_id === organizationId) as Recommendation[];
      setItems(normalized);
    };
    void load();
    const channel = supabase.channel(`client-care-recommendations-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "recommended_products", filter: `user_id=eq.${userId}` }, () => { void load(); })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [userId, organizationId]);

  if (!items.length) return null;
  return <section className="mt-5 space-y-4 lg:col-span-12" aria-label="Recommended products and care instructions">
    {items.map(item => <article key={item.id} className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div><p className="text-sm font-bold uppercase tracking-wider text-emerald-800">{item.product.category || "Recommended for you"}</p><h3 className="mt-1 text-xl font-extrabold text-slate-950">{item.product.name}</h3><p className="mt-1 text-lg font-bold text-emerald-900">₹{Number(item.product.price_inr).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></div>
        <button type="button" onClick={() => onBuy(item.product.id)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-base font-extrabold text-white hover:bg-emerald-800"><ShoppingBag size={19}/>Buy Now (UPI)</button>
      </div>
      {(item.timing_instruction || item.custom_instructions) && <div className="mt-5 rounded-xl bg-emerald-50 p-4 sm:p-5"><h4 className="text-base font-extrabold text-emerald-950">Your care &amp; usage guide</h4>{item.timing_instruction && <p className="mt-2 text-base font-semibold leading-7 text-slate-800">{item.timing_instruction}</p>}{item.custom_instructions && <ol className="mt-3 list-decimal space-y-2 pl-6 text-base leading-7 text-slate-800">{item.custom_instructions.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, index) => <li key={`${index}-${line}`}>{line.replace(/^\s*\d+[.)]\s*/, "")}</li>)}</ol>}</div>}
    </article>)}
  </section>;
}
