import { useCallback, useEffect, useState } from "react";
import { Search, UserRound, Building2, BadgeCheck, XCircle } from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { HealthCheckupForm } from "@/components/HealthCheckupForm";
import { SunshineAdminPanel } from "@/components/SunshineAdminPanel";
import { type Profile, useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type Metric = { id: string; recorded_date: string; weight_kg: number; height_cm: number | null; blood_pressure: string | null; sugar_level: number | null; notes: string | null };
type Product = { id: string; name: string; price_inr: number };
type OrganizationApplication = { id: string; name: string; founder: string; verification_id: string | null; approval_status: "pending" | "approved" | "rejected"; created_at: string; review_note: string | null };

export default function Admin() {
  const { profile } = useAuth();
  const [clients, setClients] = useState<Profile[]>([]);
  const [selected, setSelected] = useState<Profile | null>(null);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [applications, setApplications] = useState<OrganizationApplication[]>([]);
  const [query, setQuery] = useState("");
  const [productId, setProductId] = useState("");
  const [instructions, setInstructions] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadClients = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("profiles").select("*").eq("role", "customer").order("full_name");
    if (loadError) setError(loadError.message);
    else setClients((data ?? []) as Profile[]);
  }, []);

  const loadMetrics = useCallback(async (id: string) => {
    const { data, error: loadError } = await supabase.from("health_metrics").select("*").eq("user_id", id).order("recorded_date", { ascending: false });
    if (loadError) setError(loadError.message);
    else setMetrics((data ?? []) as Metric[]);
  }, []);

  const loadApplications = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("organizations").select("id,name,founder,verification_id,approval_status,created_at,review_note").order("created_at", { ascending: false });
    if (loadError) setError(loadError.message);
    else setApplications((data ?? []) as OrganizationApplication[]);
  }, []);

  useEffect(() => {
    void loadClients();
    void loadApplications();
    void supabase.from("products").select("id,name,price_inr").eq("is_available", true).order("name").then(({ data, error: loadError }) => {
      if (loadError) setError(loadError.message);
      else setProducts((data ?? []) as Product[]);
    });
  }, [loadClients, loadApplications]);

  const reviewApplication = async (application: OrganizationApplication, status: "approved" | "rejected") => {
    setError("");
    setNotice("");
    const { error: reviewError } = await supabase.from("organizations").update({ approval_status: status, reviewed_at: new Date().toISOString() }).eq("id", application.id);
    if (reviewError) setError(reviewError.message);
    else {
      setNotice(`${application.name} ${status === "approved" ? "approved and listed" : "rejected"}.`);
      await loadApplications();
    }
  };

  const chooseClient = async (client: Profile) => {
    setSelected(client);
    setMetrics([]);
    setNotice("");
    setError("");
    await loadMetrics(client.id);
  };

  const assignProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !productId) return;
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("recommended_products").insert({
      user_id: selected.id,
      product_id: productId,
      custom_instructions: instructions || null,
    });
    if (saveError) setError(saveError.message);
    else {
      setNotice("Product recommendation saved.");
      setInstructions("");
    }
  };

  const weight = metrics[0]?.weight_kg ?? selected?.starting_weight_kg;
  const height = (metrics[0]?.height_cm ?? selected?.height_cm ?? 0) / 100;
  const bmi = height && weight ? Number(weight) / (height * height) : null;
  const bmiLabel = bmi === null ? "—" : bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal" : "Overweight";
  const filtered = clients.filter((client) => `${client.full_name} ${client.phone ?? ""} ${client.email ?? ""}`.toLowerCase().includes(query.toLowerCase()));

  return <NavigationShell>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[.16em] text-[#0F766E]">Center owner workspace</p>
        <h1 className="mt-1 text-3xl font-extrabold text-slate-900">Client management</h1>
        <p className="mt-2 text-slate-600">Review health history, record checkups, and assign products.</p>
      </div>
      <a href="/clerk-queue" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-emerald-700 px-5 font-bold text-white hover:bg-emerald-800">Open Clinic Clerk Dashboard</a>
    </div>
    {profile?.role === "admin" && <div className="mt-7"><SunshineAdminPanel adminId={profile.id}/></div>}
    {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <section className="mt-7 rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-100 text-[#15803D]"><Building2 size={21}/></span><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">LivelyLife review queue</p><h2 className="section-title">Organization applications</h2></div></div><div className="mt-5 space-y-3">{applications.map(application=><article key={application.id} className="flex flex-col gap-4 rounded-2xl border border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-900">{application.name}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${application.approval_status === "approved" ? "bg-emerald-100 text-emerald-800" : application.approval_status === "rejected" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900"}`}>{application.approval_status}</span></div><p className="mt-1 text-sm text-slate-600">Founder: {application.founder} · Verification ID: {application.verification_id || "Not provided"}</p><p className="mt-1 text-xs text-slate-500">Submitted {new Date(application.created_at).toLocaleDateString()}</p>{application.review_note&&<p className="mt-1 text-sm text-slate-500">{application.review_note}</p>}</div><div className="flex shrink-0 gap-2">{application.approval_status!=="approved"&&<button onClick={()=>void reviewApplication(application,"approved")} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"><BadgeCheck size={17}/> Approve & list</button>}{application.approval_status!=="rejected"&&<button onClick={()=>void reviewApplication(application,"rejected")} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50"><XCircle size={17}/> Reject</button>}</div></article>)}{!applications.length&&<p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No organization applications have been submitted.</p>}</div></section>
    <div className="mt-7 grid gap-6 lg:grid-cols-[330px_1fr]">
      <aside className="h-fit rounded-2xl border border-emerald-100 bg-white p-4">
        <label className="relative block"><Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input aria-label="Search clients" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search clients" className="field-input pl-10" /></label>
        <div className="mt-3 max-h-[65dvh] space-y-2 overflow-y-auto">
          {filtered.map((client) => <button key={client.id} onClick={() => void chooseClient(client)} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition ${selected?.id === client.id ? "bg-emerald-50 ring-1 ring-emerald-200" : "hover:bg-slate-50"}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-[#15803D]"><UserRound size={19} /></span>
            <span className="min-w-0"><span className="block truncate font-bold text-slate-800">{client.full_name}</span><span className="block truncate text-sm text-slate-500">{client.phone || client.email}</span></span>
          </button>)}
          {!filtered.length && <p className="p-4 text-center text-sm text-slate-500">No clients found.</p>}
        </div>
      </aside>
      <div className="space-y-5">
        {!selected ? <div className="grid min-h-60 place-items-center rounded-2xl border border-dashed border-emerald-200 bg-white p-8 text-center text-slate-500">Select a client to view their health profile.</div> : <>
          <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
            <h2 className="section-title">{selected.full_name}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="metric-chip"><span>Current weight</span><strong>{weight ? `${weight} kg` : "—"}</strong></div>
              <div className="metric-chip"><span>Starting / target</span><strong>{selected.starting_weight_kg ?? "—"} / {selected.target_weight_kg ?? "—"} kg</strong></div>
              <div className="metric-chip"><span>Live BMI</span><strong>{bmi === null ? "—" : bmi.toFixed(1)}</strong><span className="mt-1 w-fit rounded-full bg-white px-2.5 py-1 font-semibold text-[#15803D]">{bmiLabel}</span></div>
            </div>
            <h3 className="mt-6 font-bold text-slate-800">Health history</h3>
            <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-emerald-50"><tr>{["Date", "Weight", "Blood pressure", "Sugar", "Notes"].map((title) => <th key={title} className="px-3 py-2">{title}</th>)}</tr></thead><tbody>
              {metrics.map((metric) => <tr key={metric.id} className="border-t"><td className="px-3 py-2">{metric.recorded_date}</td><td className="px-3 py-2">{metric.weight_kg} kg</td><td className="px-3 py-2">{metric.blood_pressure || "—"}</td><td className="px-3 py-2">{metric.sugar_level ?? "—"}</td><td className="px-3 py-2">{metric.notes || "—"}</td></tr>)}
              {!metrics.length && <tr><td colSpan={5} className="px-3 py-5 text-center text-slate-500">No checkups yet.</td></tr>}
            </tbody></table></div>
          </section>
          <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7"><h2 className="section-title">Record a checkup</h2><HealthCheckupForm userId={selected.id} onSaved={() => void loadMetrics(selected.id)} /></section>
          <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7">
            <h2 className="section-title">Recommend a product</h2>
            <form onSubmit={assignProduct} className="mt-4 space-y-4">
              <label className="field-label">Product<select required value={productId} onChange={(event) => setProductId(event.target.value)} className="field-input"><option value="">Choose a product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} — ₹{Number(product.price_inr).toFixed(0)}</option>)}</select></label>
              <label className="field-label">Personal instructions<textarea rows={3} value={instructions} onChange={(event) => setInstructions(event.target.value)} className="field-input" placeholder="Add tailored guidance for this client" /></label>
              <button className="primary-button">Save recommendation</button>
            </form>
          </section>
        </>}
      </div>
    </div>
  </NavigationShell>;
}
