import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Megaphone, Quote } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { postMediaKind } from "@/components/postMedia";

type Announcement = {
  id: string;
  title: string;
  body: string;
  media_url: string | null;
  media_type: "article" | "image" | "video";
  created_at: string;
};

type WellnessItem = {
  id: string;
  title: string;
  content: string;
  content_type: "instruction" | "quote" | "guideline";
  active_date: string;
};

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function ClientOrganizationFeed({ organizationId }: { organizationId: string }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [wellness, setWellness] = useState<WellnessItem[]>([]);

  const loadFeed = useCallback(async () => {
    const today = localDateString();
    const [announcementResult, todayResult] = await Promise.all([
      supabase.from("organization_posts")
        .select("id,title,body,media_url,media_type,created_at")
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .order("created_at", { ascending: false }),
      supabase.from("organization_wellness_content")
        .select("id,title,content,content_type,active_date")
        .eq("organization_id", organizationId)
        .eq("active_date", today)
        .order("created_at", { ascending: false }),
    ]);

    setAnnouncements((announcementResult.data ?? []) as Announcement[]);
    if (todayResult.data?.length) {
      setWellness(todayResult.data as WellnessItem[]);
    } else {
      const { data } = await supabase.from("organization_wellness_content")
        .select("id,title,content,content_type,active_date")
        .eq("organization_id", organizationId)
        .lt("active_date", today)
        .order("active_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5);
      setWellness((data ?? []) as WellnessItem[]);
    }
  }, [organizationId]);

  useEffect(() => { void loadFeed(); }, [loadFeed]);

  useEffect(() => {
    const channel = supabase.channel(`organization-client-feed-${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "organization_posts", filter: `organization_id=eq.${organizationId}` }, () => { void loadFeed(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "organization_wellness_content", filter: `organization_id=eq.${organizationId}` }, () => { void loadFeed(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, loadFeed]);

  return <section aria-labelledby="organization-feed-heading" className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6">
    <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><Megaphone size={20} /></span><div><p className="text-sm font-bold uppercase tracking-wider text-emerald-900">From Your Organization</p><h2 id="organization-feed-heading" className="text-2xl font-extrabold text-slate-950 sm:text-3xl">Club Announcements</h2></div></div>
    {announcements.length > 0 && <div className="mt-5 space-y-3">{announcements.map(post => <article key={post.id} className="rounded-2xl border border-l-4 border-emerald-100 border-l-emerald-500 bg-white p-4 shadow-sm sm:p-5">
      <p className="text-sm font-bold uppercase tracking-wider text-slate-700">Announcement</p>
      <h3 className="mt-1 text-xl font-bold text-slate-950 sm:text-2xl">{post.title}</h3>
      {post.body && <p className="mt-2 whitespace-pre-line text-lg font-medium leading-relaxed text-slate-900 sm:text-xl">{post.body}</p>}
      {post.media_url && postMediaKind(post.media_type, post.media_url) === "image" && <div className="mt-3 overflow-hidden rounded-xl bg-muted/30"><img src={post.media_url} alt={post.title} loading="lazy" className="mx-auto block h-auto w-auto max-h-[380px] max-w-full rounded-xl object-contain sm:max-h-[440px]" /></div>}
      {post.media_url && postMediaKind(post.media_type, post.media_url) === "video" && <video controls playsInline preload="metadata" className="mx-auto mt-3 block h-auto w-auto max-h-[420px] max-w-full rounded-xl bg-black"><source src={post.media_url} /></video>}
      {post.media_url && postMediaKind(post.media_type, post.media_url) === "article" && <a href={post.media_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-bold text-emerald-800 underline">Read announcement</a>}
      <time className="mt-3 block text-sm text-slate-700" dateTime={post.created_at}>{new Date(post.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time>
    </article>)}</div>}
    {wellness.length > 0 && <div className="mt-5 space-y-3">{wellness.map(item => {
      const isQuote = item.content_type === "quote";
      return <article key={item.id} className={isQuote ? "rounded-xl border-2 border-l-4 border-amber-300 border-l-amber-400 bg-amber-50/90 p-6 shadow-sm sm:p-8" : "rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm"}>
        <p className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${isQuote ? "text-amber-800" : "text-slate-500"}`}>{isQuote ? <Quote size={14} /> : <CalendarDays size={14} />}{item.content_type} · {new Date(`${item.active_date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</p>
        <h3 className={`mt-2 ${isQuote ? "text-xl font-bold text-amber-950 sm:text-2xl" : "text-xl font-bold text-slate-950 sm:text-2xl"}`}>{item.title}</h3>
        <p className={`mt-2 whitespace-pre-line leading-relaxed ${isQuote ? "text-lg font-medium text-amber-900/90 sm:text-xl" : "text-lg font-medium text-slate-900 sm:text-xl"}`}>{item.content}</p>
      </article>;
    })}</div>}
    {!announcements.length && !wellness.length && <p className="mt-5 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 px-4 py-5 text-base text-slate-900">No organization announcements or daily wellness notes yet.</p>}
  </section>;
}
