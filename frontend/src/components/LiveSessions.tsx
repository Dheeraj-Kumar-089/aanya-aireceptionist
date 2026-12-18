import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarClock, ExternalLink, Radio, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Meeting = { id: string; title: string; room_slug: string; status: "live" | "scheduled"; scheduled_for: string; meeting_provider: string; external_meeting_url: string | null };

function safeExternalUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function joinLabel(url: string) {
  if (url.includes("zoom.us")) return "Join on Zoom";
  if (url.includes("meet.google.com")) return "Join on Google Meet";
  return "Join Live Meeting";
}

export function LiveSessions({ organizationId, showSessions = true }: { organizationId: string; showSessions?: boolean }) {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const navigate = useNavigate();
  const load = useCallback(async () => {
    if (!organizationId) { setMeetings([]); return; }
    const { data, error } = await supabase.from("live_meetings").select("id,title,room_slug,status,scheduled_for,meeting_provider,external_meeting_url").eq("organization_id", organizationId).in("status", ["live", "scheduled"]).order("scheduled_for", { ascending: true });
    setMeetings(error ? [] : (data ?? []) as Meeting[]);
  }, [organizationId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!organizationId) return;
    const channel = supabase.channel(`client-live-sessions-${organizationId}`).on("postgres_changes", { event: "*", schema: "public", table: "live_meetings", filter: `organization_id=eq.${organizationId}` }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, load]);

  const live = meetings.filter(meeting => meeting.status === "live");
  const joinButton = (meeting: Meeting, compact = false) => {
    const externalUrl = meeting.meeting_provider === "external" ? safeExternalUrl(meeting.external_meeting_url) : null;
    const label = externalUrl ? joinLabel(externalUrl) : "Join Live Session";
    const className = compact
      ? "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-base font-extrabold text-rose-950 hover:bg-rose-50 sm:w-auto"
      : "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-lg font-extrabold text-white shadow-sm hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 sm:w-auto";
    if (externalUrl) return <a key={meeting.id} href={externalUrl} target="_blank" rel="noopener noreferrer" className={className}><ExternalLink size={20}/>{label}</a>;
    return <button key={meeting.id} type="button" disabled={meeting.status !== "live" || meeting.meeting_provider === "external"} onClick={() => navigate(`/meeting/${meeting.room_slug}`)} className={`${className} disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700`}><Video size={20}/>{meeting.status === "live" ? label : "Join when live"}</button>;
  };

  return <div className="space-y-5">
    {live.length > 0 && <section aria-live="polite" className="space-y-3 rounded-2xl border-2 border-rose-700 bg-rose-700 p-5 text-white shadow-lg sm:p-6"><div className="flex items-center gap-3"><Radio className="h-7 w-7 shrink-0 animate-pulse"/><div><p className="text-xl font-extrabold sm:text-2xl">Session is Live Now</p><p className="mt-1 text-base font-semibold text-rose-50">{live.map(item => item.title).join(" · ")}</p></div></div><div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{live.map(meeting => joinButton(meeting, true))}</div></section>}
    {showSessions && <section aria-label="Live sessions" className="space-y-4">
      <h2 className="text-2xl font-extrabold text-slate-950">Live Sessions</h2>
      {meetings.length ? meetings.map(meeting => <article key={meeting.id} className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div className="min-w-0"><span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-extrabold ${meeting.status === "live" ? "bg-rose-100 text-rose-950" : "bg-sky-100 text-sky-950"}`}>{meeting.status === "live" ? <><Radio size={15}/>Live now</> : <><CalendarClock size={15}/>Scheduled</>}</span><h3 className="mt-3 break-words text-xl font-extrabold text-slate-950 sm:text-2xl">{meeting.title}</h3><p className="mt-2 text-base font-semibold text-slate-800">{new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(new Date(meeting.scheduled_for))}</p></div><div className="w-full sm:w-auto">{meeting.status === "live" || meeting.meeting_provider === "external" ? joinButton(meeting) : <button type="button" disabled className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-200 px-5 py-3 text-lg font-extrabold text-slate-700 sm:w-auto"><Video size={20}/>Join when live</button>}</div></div></article>) : <p className="rounded-2xl border border-slate-200 bg-white p-6 text-lg font-semibold text-slate-800">No live sessions scheduled right now.</p>}
    </section>}
  </div>;
}
