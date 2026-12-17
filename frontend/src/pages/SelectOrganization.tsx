import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Building2, Globe2, MapPin } from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type Organization = { id: string; name: string; area: string; district: string; description: string | null };

export default function SelectOrganization() {
  const { user, loading, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [showOrganizations, setShowOrganizations] = useState(false);
  const [loadingOrganizations, setLoadingOrganizations] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const browseOrganizations = async () => {
    if (!user) return;
    setError("");
    setLoadingOrganizations(true);
    setShowOrganizations(true);
    const { data, error: loadError } = await supabase.from("organizations").select("id,name,area,district,description").eq("approval_status", "approved").order("name");
    if (loadError) setError("Unable to load approved organizations. Please try again.");
    else setOrganizations((data ?? []) as Organization[]);
    setLoadingOrganizations(false);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) { setError("Select an organization to continue."); return; }
    setBusy(true);
    setError("");
    const { error: assignError } = await supabase.rpc("assign_joined_organization", { p_organization_id: selectedId });
    if (assignError) {
      setError(assignError.message.includes("already assigned") ? "Your account already has an organization assigned. Refresh and sign in again." : "Unable to save your organization. Please select an approved organization and try again.");
      setBusy(false);
      return;
    }
    await refreshProfile();
    navigate("/dashboard", { replace: true });
  };

  if (loading || !user) return <div className="grid min-h-48 place-items-center text-emerald-800">Loading your welcome options…</div>;

  return <NavigationShell><section className="mx-auto max-w-4xl rounded-3xl border border-emerald-100 bg-white p-7 shadow-sm sm:p-9">
    <p className="text-sm font-bold uppercase tracking-[.16em] text-emerald-800">Welcome to livelyLife</p>
    <h1 className="mt-2 text-3xl font-extrabold text-slate-900 sm:text-4xl">Choose how you’d like to begin</h1>
    <p className="mt-3 max-w-2xl leading-7 text-slate-600">Your account is ready. Join a wellness organization for its client program, or start exploring the global community right away.</p>

    {!showOrganizations ? <div className="mt-7 grid gap-4 md:grid-cols-2">
      <button type="button" onClick={() => void browseOrganizations()} className="group rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-left transition hover:border-emerald-500 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-700 text-white"><Building2 /></span>
        <span className="mt-5 block text-xl font-extrabold text-slate-900">Browse &amp; Join a Wellness Organization</span>
        <span className="mt-2 block leading-6 text-slate-600">Find your club from approved wellness organizations and connect to its client program.</span>
        <span className="mt-5 inline-flex items-center gap-2 font-bold text-emerald-800">Browse organizations <ArrowRight size={17} /></span>
      </button>
      <button type="button" onClick={() => navigate("/community")} className="group rounded-2xl border border-violet-200 bg-violet-50/70 p-6 text-left transition hover:border-violet-400 hover:bg-violet-50 focus:outline-none focus:ring-2 focus:ring-violet-500">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-700 text-white"><Globe2 /></span>
        <span className="mt-5 block text-xl font-extrabold text-slate-900">Explore the livelyLife Global Community</span>
        <span className="mt-2 block leading-6 text-slate-600">Visit the global wellness feed and Today’s Sunshine now, even before joining a club.</span>
        <span className="mt-5 inline-flex items-center gap-2 font-bold text-violet-800">Explore community <ArrowRight size={17} /></span>
      </button>
    </div> : <div className="mt-7">
      <button type="button" onClick={() => { setShowOrganizations(false); setError(""); }} className="inline-flex items-center gap-2 rounded-lg py-2 font-bold text-emerald-800 hover:text-emerald-950"><ArrowLeft size={17} /> Back to options</button>
      <h2 className="mt-3 text-2xl font-extrabold text-slate-900">Choose an approved organization</h2>
      <p className="mt-1 text-slate-600">Select your club to connect your account to its client program.</p>
      {loadingOrganizations ? <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Loading approved organizations…</p> : <form onSubmit={submit} className="mt-5 space-y-4">
        {organizations.map(org => <button key={org.id} type="button" aria-pressed={selectedId === org.id} onClick={() => setSelectedId(org.id)} className={`w-full rounded-2xl border p-4 text-left transition ${selectedId === org.id ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-100" : "border-slate-200 hover:border-emerald-300"}`}><span className="block font-bold text-slate-900">{org.name}</span><span className="mt-1 flex items-center gap-1 text-sm text-slate-600"><MapPin size={14}/>{[org.area, org.district].filter(Boolean).join(", ") || "Location not listed"}</span>{org.description && <span className="mt-2 block text-sm text-slate-600">{org.description}</span>}</button>)}
        {!organizations.length && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">No approved organizations are available right now. You can still explore the global community and join a club later.</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button disabled={busy || loadingOrganizations || !organizations.length} className="primary-button w-full">{busy ? "Saving selection…" : "Join organization & continue"}</button>
      </form>}
      {error && loadingOrganizations && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>}
  </section></NavigationShell>;
}
