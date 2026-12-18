import { useEffect, useState, type FormEvent } from "react";
import { Package, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Product = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price_inr: number;
  is_available: boolean | null;
};

const blank = { name: "", category: "", description: "", price_inr: "" };

export function OrganizationProductManagement({ organizationId, onCatalogChange }: { organizationId: string; onCatalogChange: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = async () => {
    const { data, error: loadError } = await supabase.from("products").select("id,name,category,description,price_inr,is_available").eq("organization_id", organizationId).order("name");
    if (loadError) setError(loadError.message);
    else setProducts((data ?? []) as Product[]);
  };

  useEffect(() => { void load(); }, [organizationId]);

  const addProduct = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("products").insert({
      organization_id: organizationId,
      name: form.name.trim(),
      category: form.category.trim() || null,
      description: form.description.trim() || null,
      price_inr: Number(form.price_inr),
      is_available: true,
    });
    setBusy(false);
    if (saveError) setError(saveError.message);
    else {
      setForm(blank);
      setNotice("Product added to the client catalog.");
      await load();
      onCatalogChange();
    }
  };

  const deleteProduct = async (product: Product) => {
    setError("");
    const { error: deleteError } = await supabase.from("products").delete().eq("id", product.id);
    if (deleteError) setError(deleteError.message);
    else {
      setProducts((items) => items.filter((item) => item.id !== product.id));
      onCatalogChange();
      setNotice(`${product.name} removed from the catalog.`);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
      <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><Package size={21} /></span><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Master Admin</p><h2 className="section-title">Add a product</h2></div></div>
        <form onSubmit={addProduct} className="mt-5 space-y-3">
          <label className="field-label">Product name<input required maxLength={160} className="field-input mt-1" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label className="field-label">Category<input className="field-input mt-1" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
          <label className="field-label">Description<textarea className="field-input mt-1" rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <label className="field-label">Price (INR)<input required type="number" min="0" step="0.01" className="field-input mt-1" value={form.price_inr} onChange={(event) => setForm({ ...form, price_inr: event.target.value })} /></label>
          <button disabled={busy} className="primary-button w-full"><Plus size={17} />{busy ? "Adding..." : "Add to catalog"}</button>
        </form>
      </section>
      <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
        <h2 className="section-title">Product catalog</h2>
        <p className="mt-1 text-sm text-slate-500">Available products can be recommended and ordered by clients.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <div className="mt-4 space-y-3">
          {products.map((product) => <article key={product.id} className="flex items-start justify-between gap-3 rounded-xl bg-[#f6faf7] p-4">
            <div><span className="text-xs font-bold uppercase tracking-wider text-emerald-700">{product.category || "Uncategorized"}{!product.is_available && " · Unavailable"}</span><h3 className="mt-1 font-bold text-slate-900">{product.name}</h3>{product.description && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{product.description}</p>}<p className="mt-2 font-extrabold text-[#15803D]">₹{Number(product.price_inr).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></div>
            <button type="button" aria-label={`Delete ${product.name}`} onClick={() => void deleteProduct(product)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={17} /></button>
          </article>)}
          {!products.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No products in the catalog yet.</p>}
        </div>
      </section>
    </div>
  );
}
