import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { MasterMetricConfiguration } from "@/components/MasterMetricConfiguration";
import { OrganizationClientOverview, type AttendanceEntry } from "@/components/OrganizationClientOverview";
import { OrganizationGuidancePanel } from "@/components/OrganizationGuidancePanel";
import { OrganizationQuoteManager } from "@/components/OrganizationQuoteManager";
import { OrganizationBillingSettings } from "@/components/OrganizationBillingSettings";
import type { MetricParameter } from "@/components/ConfiguredCheckupForm";
import { OrganizationOrdersPanel } from "@/components/OrganizationOrdersPanel";
import { OrganizationPublishingPortal } from "@/components/OrganizationPublishingPortal";
import { OrganizationProductManagement } from "@/components/OrganizationProductManagement";
import { OrganizationNotificationBell } from "@/components/OrganizationNotificationBell";
import { LiveMeetingsManagement } from "@/components/LiveMeetingsManagement";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { getOrganizationAccess } from "@/lib/organizationAccess";
import { Plus, Trash2 } from "lucide-react";

type TeamRole = "Master Admin" | "Metrics Team" | "Instructors/Coaches";
type Member = { id: string; user_id: string | null; full_name: string; email: string; role: TeamRole; roles: TeamRole[] };
type Client = { id: string; full_name: string; email: string | null; phone: string | null; height_cm: number | null; starting_weight_kg: number | null; metric_values: Record<string, { value: number | string; updated_at?: string }>; latest_updated_at?: string };
type OrganizationOrder = { id: string; user_id: string; status: string; quantity: number; unit_price: number; created_at: string; delivery_address: Record<string, string>; product: { name: string } | null };
type WellnessItem = { id: string; title: string; content: string; content_type: "instruction" | "quote" | "guideline"; active_date: string };

export default function OrganizationManagement() {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orgId, setOrgId] = useState("");
  const [orgName, setOrgName] = useState("");
  const [upiId, setUpiId] = useState("");
  const [roles, setRoles] = useState<TeamRole[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [metricParameters, setMetricParameters] = useState<MetricParameter[]>([]);
  const [attendanceEntries, setAttendanceEntries] = useState<AttendanceEntry[]>([]);
  const [dailyFeeRate, setDailyFeeRate] = useState(50);
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [members, setMembers] = useState<Member[]>([]);
  const [products, setProducts] = useState<{id:string;name:string;category:string|null;price_inr:number}[]>([]);
  const [wellnessContent, setWellnessContent] = useState<WellnessItem[]>([]);
  const [wellnessForm, setWellnessForm] = useState({ title: "", content: "", content_type: "instruction" as WellnessItem["content_type"], active_date: new Date().toISOString().slice(0, 10) });
  const [selectedClient, setSelectedClient] = useState(() => searchParams.get("client") ?? "");
  const [newMember, setNewMember] = useState({ full_name: "", email: "", roles: ["Instructors/Coaches"] as TeamRole[] });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const isMaster = roles.includes("Master Admin");
  const isMetrics = roles.includes("Metrics Team");
  const isCoach = roles.includes("Instructors/Coaches");
  const roleLabel = roles.join(" + ");
  const view = searchParams.get("view") || "metrics";
  const activeClient = clients.find((client) => client.id === selectedClient) ?? null;
  const guidanceRef = useRef<HTMLDivElement>(null);

  const load = async (id: string, owner = false) => {
    const yearStart = `${new Date().getFullYear()}-01-01`;
    const today = new Date().toISOString().slice(0, 10);
    const [orgRes, clientRes, memberRes, productRes, wellnessRes, metricConfigRes, attendanceRes, billingRes] = await Promise.all([
      supabase.from("organizations").select("name,upi_id").eq("id", id).single(),
      supabase.from("organization_clients").select("client_user_id").eq("organization_id", id),
      supabase.from("team_members").select("id,user_id,full_name,email,role,roles").eq("organization_id", id),
      supabase.from("products").select("id,name,category,price_inr").eq("organization_id", id).eq("is_available", true).order("name"),
      supabase.from("organization_wellness_content").select("id,title,content,content_type,active_date").eq("organization_id", id).order("active_date", { ascending: false }),
      supabase.from("organization_metric_configs").select("parameters").eq("organization_id", id).maybeSingle(),
      supabase.from("client_attendance").select("client_id,attendance_date,status").eq("organization_id", id).gte("attendance_date", yearStart).lte("attendance_date", today),
      supabase.from("organization_billing_settings").select("daily_fee_amount").eq("organization_id", id).maybeSingle()
    ]);
    const firstError = [orgRes.error, clientRes.error, memberRes.error, productRes.error, wellnessRes.error, metricConfigRes.error, attendanceRes.error, billingRes.error].find(Boolean);
    if (firstError) { setError(firstError.message); return; }
    setOrgName(orgRes.data.name);
    setUpiId(orgRes.data.upi_id ?? "");
    setDailyFeeRate(Number(billingRes.data?.daily_fee_amount ?? 50));
    setAttendanceEntries((attendanceRes.data ?? []) as AttendanceEntry[]);
    setMetricParameters(Array.isArray(metricConfigRes.data?.parameters) ? metricConfigRes.data.parameters as MetricParameter[] : []);
    const nextMembers = ((memberRes.data ?? []) as Member[]).map(member => ({ ...member, roles: member.roles?.length ? member.roles : [member.role] }));
    setMembers(nextMembers);
    const myMember = nextMembers.find(member => member.user_id === profile?.id);
    if (!myMember && !owner) { setError("Your account is not assigned to this organization team."); return; }
    setRoles(owner ? ["Master Admin", "Metrics Team", "Instructors/Coaches"] : myMember?.roles ?? []);
    const ids = (clientRes.data ?? []).map(row => row.client_user_id);
    if (ids.length) {
      const [profileResult, checkupResult, trendResult, goalResult] = await Promise.all([
        supabase.from("profiles").select("id,full_name,email,phone,height_cm,starting_weight_kg,created_at").in("id", ids).order("full_name"),
        supabase.from("health_metrics").select("user_id,recorded_date,created_at,height_cm,weight_kg,metric_values").eq("organization_id", id).in("user_id", ids).order("recorded_date", { ascending: false }).order("created_at", { ascending: false }),
        supabase.from("client_metric_trends").select("user_id,metric_key,value,recorded_at").eq("organization_id", id).in("user_id", ids).order("recorded_at", { ascending: false }),
        supabase.from("client_metric_goals").select("client_user_id,metric_key,current_value,updated_at").eq("organization_id", id).in("client_user_id", ids),
      ]);
      const readError = [profileResult.error, checkupResult.error, trendResult.error, goalResult.error].find(Boolean);
      if (readError) setError(readError.message);
      const latestValues = new Map<string, { metric_values: Record<string, { value: number | string; updated_at?: string }>; latest_updated_at?: string }>();
      const putValue = (clientId: string, key: string, value: number | string | null | undefined, timestamp?: string) => {
        if (value === null || value === undefined || value === "") return;
        const entry = latestValues.get(clientId) ?? { metric_values: {} };
        const normalizedKey = key.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
        const current = entry.metric_values[normalizedKey];
        const newTime = timestamp ? new Date(timestamp).getTime() : 0;
        const currentTime = current?.updated_at ? new Date(current.updated_at).getTime() : 0;
        if (!current || newTime >= currentTime) entry.metric_values[normalizedKey] = { value, updated_at: timestamp };
        if (timestamp && (!entry.latest_updated_at || newTime >= new Date(entry.latest_updated_at).getTime())) entry.latest_updated_at = timestamp;
        latestValues.set(clientId, entry);
      };
      (profileResult.data ?? []).forEach(profileRow => {
        putValue(profileRow.id, "height_cm", profileRow.height_cm, profileRow.created_at);
        putValue(profileRow.id, "weight_kg", profileRow.starting_weight_kg, profileRow.created_at);
      });
      (checkupResult.data ?? []).forEach(checkup => {
        const timestamp = checkup.created_at ?? checkup.recorded_date;
        putValue(checkup.user_id, "height_cm", checkup.height_cm, timestamp);
        putValue(checkup.user_id, "weight_kg", checkup.weight_kg, timestamp);
        Object.entries(checkup.metric_values ?? {}).forEach(([key, value]) => putValue(checkup.user_id, key, value as number | string | null, timestamp));
      });
      (trendResult.data ?? []).forEach(point => putValue(point.user_id, point.metric_key, point.value, point.recorded_at));
      (goalResult.data ?? []).forEach(goal => putValue(goal.client_user_id, goal.metric_key, goal.current_value, goal.updated_at));
      if (profileResult.error) setError(profileResult.error.message);
      else setClients((profileResult.data ?? []).map(profileRow => ({
        ...profileRow,
        metric_values: latestValues.get(profileRow.id)?.metric_values ?? {},
        latest_updated_at: latestValues.get(profileRow.id)?.latest_updated_at,
      })) as Client[]);
    } else setClients([]);
    setProducts((productRes.data ?? []) as typeof products);
    setWellnessContent((wellnessRes.data ?? []) as WellnessItem[]);
  };
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    getOrganizationAccess(profile.id).then(access => {
      if (cancelled) return;
      if (!access) setError("No organization access was found for this account.");
      else {
        setOrgId(access.organizationId);
        setRoles(access.roles);
        void load(access.organizationId, access.isOwner);
      }
    }).catch(loadError => { if (!cancelled) setError(loadError.message); });
    return () => { cancelled = true; };
  }, [profile?.id]);
  useEffect(() => {
    const clientId = searchParams.get("client");
    if (clientId) setSelectedClient(clientId);
  }, [searchParams]);
  useEffect(() => {
    if (activeClient) guidanceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeClient]);

  const addMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newMember.roles.length) { setError("Select at least one team role."); return; }
    const { error: saveError } = await supabase.from("team_members").insert({ organization_id: orgId, full_name: newMember.full_name.trim(), email: newMember.email.trim().toLowerCase(), role: newMember.roles[0] ?? "Instructors/Coaches", roles: newMember.roles });
    if (saveError) setError(saveError.message); else { setNewMember({ full_name: "", email: "", roles: ["Instructors/Coaches"] }); setMessage("Team invitation entry added. The member will be linked when they register with this email."); void load(orgId); }
  };
  const deleteMember = async (id: string) => {
    const { error: saveError } = await supabase.from("team_members").delete().eq("id", id);
    if (saveError) setError(saveError.message); else { setMembers(members.filter(member => member.id !== id)); setMessage("Team member removed."); }
  };
  const saveMemberRoles = async (member: Member, nextRoles: TeamRole[]) => {
    if (!nextRoles.length) { setError("A staff member must have at least one role."); return; }
    const primaryRole = nextRoles[0] ?? "Instructors/Coaches";
    const { error: saveError } = await supabase.from("team_members").update({ roles: nextRoles, role: primaryRole }).eq("id", member.id).eq("organization_id", orgId);
    if (saveError) setError(saveError.message);
    else setMembers(rows => rows.map(row => row.id === member.id ? { ...row, roles: nextRoles, role: primaryRole } : row));
  };
  const saveUpiId = async (event: React.FormEvent) => {
    event.preventDefault();
    const { error: saveError } = await supabase.from("organizations").update({ upi_id: upiId.trim() || null }).eq("id", orgId);
    if (saveError) setError(saveError.message); else setMessage("Direct UPI payment details saved for client checkout.");
  };
  const saveWellness = async (event: React.FormEvent) => {
    event.preventDefault();
    const { error: saveError } = await supabase.from("organization_wellness_content").insert({ organization_id: orgId, ...wellnessForm });
    if (saveError) setError(saveError.message); else { setWellnessForm({ ...wellnessForm, title: "", content: "" }); setMessage("Daily wellness content published."); void load(orgId); }
  };
  const markAttendance = async (clientId: string, status: "present" | "absent") => {
    setError("");
    const { error: saveError } = await supabase.from("client_attendance").upsert({ organization_id: orgId, client_id: clientId, attendance_date: attendanceDate, status, marked_by: profile?.id }, { onConflict: "client_id,attendance_date" });
    if (saveError) { setError(saveError.message); return; }
    setAttendanceEntries(entries => [...entries.filter(entry => !(entry.client_id === clientId && entry.attendance_date === attendanceDate)), { client_id: clientId, attendance_date: attendanceDate, status }]);
  };
  const removeWellness = async (id: string) => {
    const { error: deleteError } = await supabase.from("organization_wellness_content").delete().eq("id", id);
    if (deleteError) setError(deleteError.message); else setWellnessContent(items => items.filter(item => item.id !== id));
  };

  const navigation = [
    ...((isMaster || isMetrics || isCoach) ? [{ id: "metrics", label: "Client Metrics" }] : []),
    ...((isMaster || isCoach) ? [{ id: "quotes", label: "Daily Quote" }] : []),
    ...((isMaster || isMetrics) ? [{ id: "metric-definitions", label: "Metric Definitions" }] : []),
    ...((isMaster || isCoach) ? [{ id: "posts", label: "Announcements" }, { id: "meetings", label: "Live Meetings" }] : []),
    ...(isMaster ? [{ id: "billing", label: "Attendance & Billing" }, { id: "products", label: "Products" }, { id: "team", label: "Team" }] : []),
    ...(isCoach && !isMaster ? [{ id: "orders", label: "Orders & Billing" }] : []),
  ];
  const validViews = new Set([...navigation.map(item => item.id), ...(isMaster ? ["payment", "orders"] : [])]);
  const displayedView = validViews.has(view) ? view : navigation[0]?.id ?? "metrics";
  const chooseView = (section: string) => setSearchParams({ view: section });

  return <NavigationShell><div className="space-y-6">
    <header className="rounded-[28px] bg-[#123f36] p-4 text-white sm:p-8"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="text-sm font-bold uppercase tracking-[.18em] text-emerald-200">Organization workspace</p><h1 className="mt-2 break-words text-2xl font-extrabold sm:text-3xl">{orgName || "Management"}</h1><p className="mt-1 text-emerald-100">{isMaster ? "Master Admin / Organization Owner" : `Team roles · ${roleLabel || "Loading access…"}`}</p></div>{profile?.id && (isMaster || isCoach) && <OrganizationNotificationBell userId={profile.id} organizationName={orgName} onSelectClient={clientId => { setSelectedClient(clientId ?? ""); setSearchParams(clientId ? { view: "metrics", client: clientId } : { view: "metrics" }); }} />}</div><div className="mt-5 flex flex-wrap items-end justify-between gap-4"><div className="rounded-2xl bg-white/10 px-4 py-3"><span className="text-sm text-emerald-100">Active clients</span><strong className="ml-3 text-2xl">{clients.length}</strong></div></div></header>
    <nav aria-label="Organization workspace sections" className="flex min-w-0 flex-nowrap gap-2 overflow-x-auto rounded-2xl border border-emerald-100 bg-white p-2">{navigation.map(section=><button key={section.id} type="button" onClick={()=>chooseView(section.id)} aria-current={displayedView===section.id ? "page" : undefined} className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${displayedView===section.id?"bg-emerald-700 text-white":"text-slate-700 hover:bg-emerald-50"}`}>{section.label}</button>)}</nav>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
    {displayedView === "billing" && isMaster && <><OrganizationBillingSettings organizationId={orgId} initialRate={dailyFeeRate} onSaved={setDailyFeeRate}/><OrganizationOrdersPanel organizationId={orgId}/></>}
    {displayedView === "payment" && isMaster && <section className="max-w-2xl rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7"><h2 className="section-title">Direct UPI checkout setup</h2><p className="mt-1 text-sm text-slate-600">Clients pay the organization directly with no platform fee. Add the UPI ID used to receive payments; clients submit the 12-digit UTR for manual review in Orders.</p><form onSubmit={saveUpiId} className="mt-4 flex flex-col gap-3 sm:flex-row"><label className="field-label flex-1">Organization UPI ID<input type="text" required className="field-input mt-1" value={upiId} onChange={event=>setUpiId(event.target.value)} placeholder="name@bank" autoComplete="off"/></label><button className="primary-button self-end">Save UPI details</button></form></section>}
    {displayedView === "metrics" && (isMaster || isMetrics || isCoach) && <div className="space-y-5"><OrganizationClientOverview clients={clients} parameters={metricParameters} selectedClientId={selectedClient} onSendGuidance={(clientId) => setSelectedClient(clientId)} expandedPanel={activeClient && <OrganizationGuidancePanel key={activeClient.id} organizationId={orgId} client={activeClient} canEditMetricValues={isCoach} onClose={() => setSelectedClient("")}/>} guidanceRef={guidanceRef} attendanceDate={attendanceDate} attendanceEntries={attendanceEntries} dailyFeeRate={dailyFeeRate} onAttendanceDateChange={setAttendanceDate} onMarkAttendance={(clientId, status) => void markAttendance(clientId, status)}/></div>}
    {displayedView === "quotes" && (isMaster || isCoach) && <OrganizationQuoteManager organizationId={orgId} />}
    {displayedView === "metric-definitions" && (isMaster || isMetrics) && <MasterMetricConfiguration organizationId={orgId} canEdit/>}
    {displayedView === "orders" && (isMaster || isCoach) && <OrganizationOrdersPanel organizationId={orgId}/>}
    {displayedView === "meetings" && (isMaster || isCoach) && profile?.id && <LiveMeetingsManagement organizationId={orgId} userId={profile.id}/>}
    {displayedView === "products" && isMaster && <OrganizationProductManagement organizationId={orgId} onCatalogChange={() => { void load(orgId); }}/>}
    {displayedView === "posts" && (isMaster || isCoach) && <div className="space-y-5"><OrganizationPublishingPortal organizationId={orgId} authorId={profile!.id}/>{isCoach && <section className="rounded-2xl border border-emerald-100 bg-white p-5"><h2 className="section-title">Daily wellness content</h2><p className="mt-1 text-sm text-slate-500">Share daily instructions, quotes, and guidelines with clients.</p><form onSubmit={saveWellness} className="mt-4 grid gap-3"><input required className="field-input" placeholder="Title or attribution" value={wellnessForm.title} onChange={e=>setWellnessForm({...wellnessForm,title:e.target.value})}/><select className="field-input" value={wellnessForm.content_type} onChange={e=>setWellnessForm({...wellnessForm,content_type:e.target.value as WellnessItem["content_type"]})}><option value="instruction">Physical instruction</option><option value="guideline">Wellness guideline</option><option value="quote">Mental wellness quote</option></select><textarea required className="field-input" rows={4} placeholder="Write content for your clients" value={wellnessForm.content} onChange={e=>setWellnessForm({...wellnessForm,content:e.target.value})}/><label className="field-label">Show on date<input required type="date" className="field-input" value={wellnessForm.active_date} onChange={e=>setWellnessForm({...wellnessForm,active_date:e.target.value})}/></label><button className="primary-button"><Plus size={16}/> Publish content</button></form><div className="mt-4 space-y-2">{wellnessContent.map(item=><article key={item.id} className="flex justify-between gap-3 rounded-xl bg-slate-50 p-4"><div><span className="text-xs font-bold uppercase text-emerald-700">{item.content_type} · {item.active_date}</span><h3 className="mt-1 font-bold">{item.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{item.content}</p></div><button aria-label="Remove wellness content" onClick={()=>void removeWellness(item.id)} className="h-fit rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={17}/></button></article>)}</div></section>}</div>}
    {displayedView === "team" && isMaster && <section className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-7"><h2 className="section-title">Team members</h2><p className="mt-1 text-sm text-slate-500">Assign overlapping responsibilities; every selected role is active for that staff member.</p><div className="mt-4 space-y-3">{members.map(member=><article key={member.id} className="rounded-xl bg-slate-50 p-4"><div className="flex items-start justify-between gap-3"><div><b className="block">{member.full_name}</b><span className="text-sm text-slate-500">{member.email}{member.user_id ? " · Linked" : " · Invite pending"}</span></div>{!member.roles.includes("Master Admin")&&<button aria-label="Remove team member" onClick={()=>void deleteMember(member.id)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={17}/></button>}</div><div className="mt-3 flex flex-wrap gap-3">{(["Instructors/Coaches","Metrics Team","Master Admin"] as TeamRole[]).map(teamRole=><label key={teamRole} className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={member.roles.includes(teamRole)} disabled={member.user_id===profile?.id} onChange={event=>void saveMemberRoles(member,event.target.checked?[...member.roles,teamRole]:member.roles.filter(item=>item!==teamRole))} className="h-4 w-4 accent-emerald-700"/>{teamRole}</label>)}</div></article>)}</div><form onSubmit={addMember} className="mt-5 space-y-3 border-t pt-5"><h3 className="font-bold">Add team member</h3><input required className="field-input" placeholder="Full name" value={newMember.full_name} onChange={e=>setNewMember({...newMember,full_name:e.target.value})}/><input required type="email" className="field-input" placeholder="Email address" value={newMember.email} onChange={e=>setNewMember({...newMember,email:e.target.value})}/><div className="flex flex-wrap gap-3">{(["Instructors/Coaches","Metrics Team","Master Admin"] as TeamRole[]).map(teamRole=><label key={teamRole} className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={newMember.roles.includes(teamRole)} onChange={event=>setNewMember(value=>({...value,roles:event.target.checked?[...value.roles,teamRole]:value.roles.filter(item=>item!==teamRole)}))} className="h-4 w-4 accent-emerald-700"/>{teamRole}</label>)}</div><button disabled={!newMember.roles.length} className="primary-button"><Plus size={16}/> Add staff member</button></form></section>}
  </div></NavigationShell>;
}
