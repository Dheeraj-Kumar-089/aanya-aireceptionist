import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Users,
  SlidersHorizontal,
  X,
  LogOut,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { HealthGoalTracker, type ClientMetricGoal, type MetricTrendPoint } from "@/components/HealthGoalTracker";
import { ClientBaselineEditor } from "@/components/ClientBaselineEditor";
import { ConfiguredCheckupForm, MetricParameter } from "@/components/ConfiguredCheckupForm";
import { ProductCheckoutModal } from "@/components/ProductCheckoutModal";
import { OrganizationDailyQuoteBanner } from "@/components/OrganizationDailyQuoteBanner";
import { TodaysSunshine } from "@/components/TodaysSunshine";
import { ClientOrganizationFeed } from "@/components/ClientOrganizationFeed";
import { ClientAttendanceDuesCard } from "@/components/ClientAttendanceDuesCard";
import { ClientOrdersTracking } from "@/components/ClientOrdersTracking";
import { LiveSessions } from "@/components/LiveSessions";
import { WellnessReferenceGuide } from "@/components/WellnessReferenceGuide";

type ClientOrder = { id: string; status: string; created_at: string; product: { name: string } | null };

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, profile: authProfile, signOut } = useAuth();

  const [profile, setProfile] = useState<any>(null);
  const [organizationId, setOrganizationId] = useState<string>("");
  const [metricParameters, setMetricParameters] = useState<MetricParameter[]>([]);
  const [healthMetrics, setHealthMetrics] = useState<any[]>([]);
  const [metricGoals, setMetricGoals] = useState<ClientMetricGoal[]>([]);
  const [metricTrends, setMetricTrends] = useState<MetricTrendPoint[]>([]);
  const [recentOrders, setRecentOrders] = useState<ClientOrder[]>([]);
  const [activeInlineView, setActiveInlineView] = useState<'none' | 'graphs' | 'update'>(() => {
    if (typeof window === "undefined") return "graphs";
    const savedView = window.localStorage.getItem("livelylife.dashboard.inlinePanel");
    return savedView === "graphs" || savedView === "update" ? savedView : "graphs";
  });
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutItem, setCheckoutItem] = useState<{ name: string; amount: number } | null>(null);
  const [dashboardTab, setDashboardTab] = useState<"home" | "dues" | "orders" | "sessions">("home");

  const [personalGuidance, setPersonalGuidance] = useState("");

  const fetchDashboardData = useCallback(async () => {
    try {
      if (!user) return;

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      setProfile(profileData ?? null);
      setPersonalGuidance(profileData?.instructor_instructions ?? "");

      const nextOrganizationId = profileData?.organization_id ?? "";
      setOrganizationId(nextOrganizationId);
      if (nextOrganizationId) {
        const [configResult, goalsResult, trendsResult] = await Promise.all([
          supabase.from("organization_metric_configs").select("parameters").eq("organization_id", nextOrganizationId).maybeSingle(),
          supabase.from("client_metric_goals").select("metric_key,normal_min,normal_max,current_value,updated_at").eq("organization_id", nextOrganizationId).eq("client_user_id", user.id),
          supabase.from("client_metric_trends").select("metric_key,value,recorded_at").eq("organization_id", nextOrganizationId).eq("user_id", user.id).order("recorded_at", { ascending: true }),
        ]);
        setMetricParameters(Array.isArray(configResult.data?.parameters) ? configResult.data.parameters as MetricParameter[] : []);
        setMetricGoals((goalsResult.data ?? []) as ClientMetricGoal[]);
        setMetricTrends((trendsResult.data ?? []) as MetricTrendPoint[]);
      } else {
        setMetricParameters([]);
        setMetricGoals([]);
        setMetricTrends([]);
      }

      // Load client's saved physical metrics history
      const { data: metricsData } = await supabase
        .from('health_metrics')
        .select('*')
        .eq('user_id', user.id)
        .order('recorded_date', { ascending: true });

      if (metricsData) {
        setHealthMetrics(metricsData);
      }
      const { data: orderData } = await supabase.from("client_orders").select("id,status,created_at,product:products(name)").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5);
      setRecentOrders((orderData ?? []).map(order => ({ ...order, product: Array.isArray(order.product) ? order.product[0] : order.product })) as ClientOrder[]);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    }
  }, [user]);

  useEffect(() => {
    void fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void supabase.from("profiles").select("instructor_instructions").eq("id", user.id).single().then(({ data }) => {
      if (active) setPersonalGuidance(data?.instructor_instructions ?? "");
    });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    window.localStorage.setItem("livelylife.dashboard.inlinePanel", activeInlineView);
  }, [activeInlineView]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel(`client-dashboard-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles", filter: `id=eq.${user.id}` }, () => { void fetchDashboardData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "health_metrics", filter: `user_id=eq.${user.id}` }, () => { void fetchDashboardData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "client_metric_trends", filter: `user_id=eq.${user.id}` }, () => { void fetchDashboardData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "client_metric_goals", filter: `client_user_id=eq.${user.id}` }, () => { void fetchDashboardData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "client_orders", filter: `user_id=eq.${user.id}` }, () => { void fetchDashboardData(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, fetchDashboardData, organizationId]);

  useEffect(() => {
    if (!organizationId) return;
    const channel = supabase.channel(`client-metric-definitions-${organizationId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "organization_metric_configs", filter: `organization_id=eq.${organizationId}` }, () => { void fetchDashboardData(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, fetchDashboardData]);

  const isClient = authProfile?.role === "customer";
  const personalGuidanceLines = personalGuidance.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

  const latestHealthMetrics = healthMetrics[healthMetrics.length - 1];
  const bmiGoal = metricGoals.find(goal => goal.metric_key.toLowerCase().trim() === "bmi")?.current_value;
  const loggedBmi = Object.entries(latestHealthMetrics?.metric_values ?? {}).find(([key]) => key.toLowerCase().trim() === "bmi")?.[1];
  const trendBmi = metricTrends.filter(point => point.metric_key.toLowerCase().trim() === "bmi").slice(-1)[0]?.value;
  const metricBmi = Number(bmiGoal ?? loggedBmi ?? trendBmi);
  const loggedWeight = Object.entries(latestHealthMetrics?.metric_values ?? {}).find(([key]) => key.toLowerCase().trim() === "weight_kg")?.[1];
  const weightForBmi = Number(latestHealthMetrics?.weight_kg ?? loggedWeight ?? profile?.starting_weight_kg);
  const heightForBmi = Number(profile?.height_cm);
  const currentBmi = Number.isFinite(metricBmi) && metricBmi > 0
    ? metricBmi
    : Number.isFinite(weightForBmi) && weightForBmi > 0 && Number.isFinite(heightForBmi) && heightForBmi > 0
      ? weightForBmi / ((heightForBmi / 100) ** 2)
      : null;

  return (
    <div className="flex min-h-dvh w-full flex-col space-y-5 overflow-x-hidden pb-[calc(3rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] sm:space-y-6">
      <div className="flex justify-end">
        <button type="button" onClick={async () => { await signOut(); navigate('/login', { replace: true }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 shadow-sm transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600" aria-label="Log out">
          <LogOut className="h-4 w-4"/><span>Log Out</span>
        </button>
      </div>
      <TodaysSunshine />
      <OrganizationDailyQuoteBanner organizationId={organizationId || authProfile?.organization_id || null} />
      {isClient && organizationId && <LiveSessions organizationId={organizationId} showSessions={dashboardTab === "sessions"} />}
      {isClient && <nav aria-label="Client dashboard sections" className="flex min-w-0 gap-2 overflow-x-auto rounded-2xl border border-emerald-100 bg-white p-2">
        <button type="button" aria-current={dashboardTab === "home" ? "page" : undefined} onClick={() => setDashboardTab("home")} className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${dashboardTab === "home" ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-emerald-50"}`}>My Wellness</button>
        <button type="button" aria-current={dashboardTab === "dues" ? "page" : undefined} onClick={() => setDashboardTab("dues")} className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${dashboardTab === "dues" ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-emerald-50"}`}>Attendance &amp; Dues</button>
        <button type="button" aria-current={dashboardTab === "orders" ? "page" : undefined} onClick={() => setDashboardTab("orders")} className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${dashboardTab === "orders" ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-emerald-50"}`}>Orders &amp; Tracking</button>
        <button type="button" aria-current={dashboardTab === "sessions" ? "page" : undefined} onClick={() => setDashboardTab("sessions")} className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${dashboardTab === "sessions" ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-emerald-50"}`}>Live Sessions</button>
      </nav>}
      {isClient && dashboardTab === "dues" ? user?.id && organizationId ? <ClientAttendanceDuesCard userId={user.id} organizationId={organizationId}/> : <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-950">Join an organization to view attendance and dues.</section> : isClient && dashboardTab === "orders" && user?.id ? <ClientOrdersTracking userId={user.id}/> : isClient && dashboardTab === "sessions" ? null : <>
      {organizationId && <div className="order-1"><ClientOrganizationFeed organizationId={organizationId} /></div>}

      <button type="button" onClick={() => navigate('/community')} className="order-2 flex w-full flex-col items-center justify-between gap-4 rounded-2xl bg-emerald-700 p-5 text-left text-white shadow-md transition-all hover:bg-teal-700 hover:shadow-lg sm:flex-row sm:p-6">
        <span className="flex items-center gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15"><Users className="h-6 w-6" /></span>
          <span><span className="block text-lg font-extrabold sm:text-xl">Explore the Global Community</span><span className="mt-1 block text-sm leading-relaxed text-emerald-50">Connect with fellow wellness members, share your journey, and find daily inspiration together.</span></span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-emerald-800 shadow-sm">Join the Conversation <span aria-hidden="true">→</span></span>
      </button>

      {recentOrders.length > 0 && <section aria-label="Recent order updates" className="order-4 rounded-2xl border border-emerald-100 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="font-extrabold text-slate-900">Recent orders</h2></div>
        <div className="mt-3 space-y-2">{recentOrders.map(order => <div key={order.id} className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50/70 px-3 py-2 text-sm"><span className="truncate font-semibold text-slate-800">{order.product?.name ?? "Wellness product"}</span><span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold capitalize text-emerald-800">{order.status.replace(/_/g, " ")}</span></div>)}</div>
      </section>}

      <div className="order-3 mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-5 md:grid-cols-2 lg:grid-cols-12">
      {/* 3. Metrics Pills Row: My Physical Matrix + Update My Input Matrix */}
      <div className="order-2 min-w-0 lg:col-span-6 lg:col-start-4 lg:row-start-1">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => setActiveInlineView(activeInlineView === 'graphs' ? 'none' : 'graphs')}
          className={`flex items-center space-x-2 px-5 py-2.5 rounded-full border font-semibold text-sm shadow-sm transition-colors ${activeInlineView === 'graphs' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white hover:bg-emerald-50 text-slate-800 hover:text-emerald-800 border-slate-200 hover:border-emerald-300'}`}
        >
          <Activity className={`w-4 h-4 ${activeInlineView === 'graphs' ? 'text-white' : 'text-emerald-600'}`} /><span>My Physical Matrix</span>
        </button>

        <button
          onClick={() => setActiveInlineView(activeInlineView === 'update' ? 'none' : 'update')}
          className={`flex items-center space-x-2 px-5 py-2.5 rounded-full border font-semibold text-sm shadow-sm transition-colors ${activeInlineView === 'update' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white hover:bg-emerald-50 text-slate-800 hover:text-emerald-800 border-slate-200 hover:border-emerald-300'}`}
        >
          <SlidersHorizontal className={`w-4 h-4 ${activeInlineView === 'update' ? 'text-white' : 'text-emerald-600'}`} /><span>Update My Input Matrix</span>
        </button>
      </div>

      {/* 4. Inline Expandable Section for Physical Matrix / Input Form */}
      {activeInlineView !== 'none' && (
        <div className="animate-in fade-in slide-in-from-top-2 duration-300 bg-white rounded-2xl border border-emerald-200 shadow-md p-6 relative">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-900">
              {activeInlineView === 'graphs' ? 'Your Physical Metrics & History Graphs' : 'Update Your Input Matrix'}
            </h3>
            <button onClick={() => setActiveInlineView('none')} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>

          {activeInlineView === 'graphs' && user && profile && (
            <HealthGoalTracker
              parameters={metricParameters}
              currentValues={{ ...(healthMetrics[healthMetrics.length - 1]?.metric_values ?? {}), height_cm: profile.height_cm ?? null, weight_kg: healthMetrics[healthMetrics.length - 1]?.weight_kg ?? profile.starting_weight_kg ?? null, target_weight_kg: profile.target_weight_kg ?? null }}
              goals={metricGoals}
              trends={metricTrends}
              checkups={healthMetrics}
              currentRecordedAt={healthMetrics[healthMetrics.length - 1]?.created_at ?? healthMetrics[healthMetrics.length - 1]?.recorded_date}
            />
          )}

          {activeInlineView === 'update' && user?.id && profile && (
            <ClientBaselineEditor userId={user.id} height={profile.height_cm ?? null} weight={profile.starting_weight_kg ?? null} onSaved={() => void fetchDashboardData()} />
          )}

          {activeInlineView === 'update' && user?.id && organizationId && (
            <ConfiguredCheckupForm
              userId={user.id}
              organizationId={organizationId}
              parameters={metricParameters}
              onSaved={() => { void fetchDashboardData(); setActiveInlineView('graphs'); }}
            />
          )}

          {activeInlineView === 'update' && !organizationId && <p className="text-sm text-slate-600">Your organization checkup form is not available yet.</p>}
          {activeInlineView === 'graphs' && !user && <p className="text-sm text-slate-600">Sign in to view your metrics.</p>}
        </div>
      )}
      </div>

      {isClient && <section className="order-1 min-w-0 w-full rounded-2xl border border-amber-100 bg-[#fffdf8] p-5 shadow-sm sm:p-6 lg:col-span-3 lg:col-start-1 lg:row-start-1 flex flex-col" aria-labelledby="personal-guidance-title">
        <div className="mb-5">
          <p className="text-sm font-extrabold uppercase tracking-[.12em] text-amber-800">WALKING BESIDE YOU • UNITED IN WELLBEING</p>
          <h2 id="personal-guidance-title" className="mt-2 text-2xl font-extrabold leading-tight text-slate-950">Your Personal Care &amp; Heartfelt Guidance</h2>
          <p className="mt-3 text-base leading-7 text-slate-700">A gentle space crafted just for you, honoring your unique journey because our community is built upon the strength and dignity of each individual.</p>
        </div>
        {personalGuidanceLines.length ? <ul className="space-y-3">{personalGuidanceLines.map((line, index) => {
          const actionable = /\[buy\]/i.test(line);
          const displayLine = line.replace(/\s*\[buy\]\s*/gi, " ").trim();
          const buyName = displayLine.replace(/[—–:-]\s*$/, "").trim();
          const parsedAmount = line.match(/₹\s*([\d,]+(?:\.\d{1,2})?)/);
          const buyAmount = parsedAmount ? Number(parsedAmount[1].replace(/,/g, "")) : 0;
          return <li key={`${index}-${line}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-100 bg-violet-50/50 p-4">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-base leading-6 text-slate-900">{displayLine}</p>
            {actionable && <button type="button" onClick={() => { setCheckoutItem({ name: buyName || displayLine, amount: buyAmount }); setCheckoutOpen(true); }} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-800"><span aria-hidden="true">₹</span>Buy Now (UPI)</button>}
          </li>;
        })}</ul> : <div className="flex min-h-28 items-center justify-center rounded-xl border border-dashed border-violet-200 bg-violet-50/50 p-5 text-center"><p className="text-sm text-slate-600">Your instructor’s one-on-one guidance and recommendations will appear here.</p></div>}
      </section>}
      <div className="order-3 min-w-0 lg:col-span-3 lg:col-start-10 lg:row-start-1 lg:sticky lg:top-5">
        <WellnessReferenceGuide currentBmi={currentBmi} />
      </div>
      </div>
      </>}

      {checkoutOpen && checkoutItem && user?.id && organizationId && <ProductCheckoutModal userId={user.id} organizationId={organizationId} itemName={checkoutItem.name} itemAmount={checkoutItem.amount} onOrderPlaced={() => setDashboardTab("orders")} onClose={() => setCheckoutOpen(false)} />}
    </div>
  );
}