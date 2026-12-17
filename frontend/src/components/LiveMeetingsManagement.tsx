import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarClock, Copy, DoorOpen, ExternalLink, Radio, Trash2, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Meeting = { id: string; title: string; room_slug: string; status: "live" | "scheduled"; scheduled_for: string; meeting_provider: string; external_meeting_url: string | null };

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function providerLabel(url: string) {
  if (url.includes("zoom.us")) return "Zoom";
  if (url.includes("meet.google.com")) return "Google Meet";
  if (url.includes("teams.microsoft.com") || url.includes("teams.live.com")) return "Microsoft Teams";
  return "External meeting";
}

export function LiveMeetingsManagement({ organizationId, userId }: { organizationId: string; userId: string }) {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [title, setTitle] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [mode, setMode] = useState<"live" | "scheduled">("live");
  const [scheduledFor, setScheduledFor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();

  const load = useCallback(async () => {
    if (!organizationId) return;
    const { data, error: queryError } = await supabase.from("live_meetings").select("id,title,room_slug,status,scheduled_for,meeting_provider,external_meeting_url").eq("organization_id", organizationId).in("status", ["live", "scheduled"]).order("scheduled_for", { ascending: true });
    if (queryError) setError(queryError.message); else setMeetings((data ?? []) as Meeting[]);
  }, [organizationId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!organizationId) return;
    const channel = supabase.channel(`staff-live-meetings-${organizationId}`).on("postgres_changes", { event: "*", schema: "public", table: "live_meetings", filter: `organization_id=eq.${organizationId}` }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, load]);

  const createMeeting = async (event: FormEvent) => {
    event.preventDefault();
    const safeUrl = validHttpUrl(meetingUrl.trim());
    if (!safeUrl) { setError("Enter a valid meeting link beginning with http:// or https://."); return; }
    setBusy(true); setError(""); setNotice("");
    const scheduledAt = mode === "live" ? new Date().toISOString() : new Date(scheduledFor).toISOString();
    const { error: insertError } = await supabase.from("live_meetings").insert({ organization_id: organizationId, created_by: userId, title: title.trim(), meeting_provider: "external", external_meeting_url: safeUrl, room_slug: `ext-${Date.now()}`, status: mode, scheduled_for: scheduledAt });
    if (insertError) setError(insertError.message);
    else { setTitle(""); setMeetingUrl(""); setScheduledFor(""); setNotice(mode === "live" ? "Meeting link published and live for your organization." : "Meeting link scheduled for your organization."); await load(); }
    setBusy(false);
  };

  const updateStatus = async (meeting: Meeting, status: "live" | "ended") => {
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("live_meetings").update({ status, ...(status === "ended" ? { ended_at: new Date().toISOString() } : {}) }).eq("id", meeting.id).eq("organization_id", organizationId);
    if (updateError) setError(updateError.message); else { setNotice(status === "live" ? "Meeting link is now live." : "Meeting session ended."); await load(); }
    setBusy(false);
  };

  const deleteMeeting = async (meeting: Meeting) => {
    setBusy(true); setError(""); setNotice("");
    const { error: deleteError } = await supabase.from("live_meetings").delete().eq("id", meeting.id).eq("organization_id", organizationId);
    if (deleteError) setError(deleteError.message); else { setNotice("Meeting removed."); await load(); }
    setBusy(false);
  };

  const copyInvite = async (meeting: Meeting) => {
    const inviteUrl = meeting.external_meeting_url || new URL(`/meeting/${meeting.room_slug}`, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setNotice("Invite link copied.");
    } catch {
      setError("Could not copy the invite link. Open the meeting link and copy it from the address bar.");
    }
  };

  return <div className="space-y-6">
    <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-900"><Video size={23}/></span><div><h2 className="text-2xl font-extrabold text-slate-950">Publish or Schedule a Meeting Link</h2><p className="mt-1 text-sm font-medium text-slate-700">Share a Zoom, Google Meet, Teams, or any secure meeting link with your organization.</p></div></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 font-semibold text-rose-950">{error}</p>}{notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-950">{notice}</p>}
      <form onSubmit={createMeeting} className="mt-5 space-y-4">
        <label className="block text-sm font-bold text-slate-900">Session Title<input required maxLength={120} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base" placeholder="Morning Yoga & Wellness" value={title} onChange={event => setTitle(event.target.value)}/></label>
        <label className="block text-sm font-bold text-slate-900">Meeting Link (Zoom, Google Meet, Teams, or custom URL)<input required type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base" placeholder="https://…" value={meetingUrl} onChange={event => setMeetingUrl(event.target.value)}/><span className="mt-1 block font-normal text-slate-600">Use a valid http:// or https:// meeting URL.</span></label>
        <fieldset><legend className="text-sm font-bold text-slate-900">Start Mode</legend><div className="mt-2 grid gap-2 sm:grid-cols-2"><label className={`flex min-h-12 items-center gap-3 rounded-xl border p-3 font-semibold ${mode === "live" ? "border-emerald-600 bg-emerald-50 text-emerald-950" : "border-slate-200 text-slate-800"}`}><input type="radio" name="external-start-mode" checked={mode === "live"} onChange={() => setMode("live")}/>Start Now</label><label className={`flex min-h-12 items-center gap-3 rounded-xl border p-3 font-semibold ${mode === "scheduled" ? "border-emerald-600 bg-emerald-50 text-emerald-950" : "border-slate-200 text-slate-800"}`}><input type="radio" name="external-start-mode" checked={mode === "scheduled"} onChange={() => setMode("scheduled")}/>Schedule for Later</label></div></fieldset>
        {mode === "scheduled" && <label className="block text-sm font-bold text-slate-900">Scheduled date and time<input required type="datetime-local" min={new Date().toISOString().slice(0, 16)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base" value={scheduledFor} onChange={event => setScheduledFor(event.target.value)}/></label>}
        <button disabled={busy || !organizationId || !userId} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 sm:w-auto"><CalendarClock size={18}/>{busy ? "Publishing…" : mode === "live" ? "Publish Live Meeting" : "Schedule Meeting"}</button>
      </form>
    </section>
    <section className="space-y-3"><h2 className="text-xl font-extrabold text-slate-950">Active &amp; Scheduled Meetings</h2>{meetings.length === 0 ? <p className="rounded-2xl border border-slate-200 bg-white p-5 font-semibold text-slate-800">No active or scheduled meetings.</p> : meetings.map(meeting => {
      const url = meeting.external_meeting_url ? validHttpUrl(meeting.external_meeting_url) : null;
      const external = meeting.meeting_provider === "external" && Boolean(url);
      return <article key={meeting.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5"><div className="min-w-0"><span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold ${meeting.status === "live" ? "bg-rose-100 text-rose-950" : "bg-sky-100 text-sky-950"}`}>{meeting.status === "live" ? <><Radio size={15}/>Live</> : <><CalendarClock size={15}/>Scheduled</>}</span><h3 className="mt-2 break-words text-lg font-extrabold text-slate-950">{meeting.title}</h3><p className="mt-1 text-sm font-medium text-slate-700">{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(meeting.scheduled_for))}{external ? ` · ${providerLabel(url!)}` : " · livelyLife room"}</p>{external && <a href={url!} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex max-w-full items-center gap-1 break-all text-sm font-semibold text-emerald-800 underline"><ExternalLink size={15} className="shrink-0"/>Open external meeting link</a>}</div><div className="flex flex-wrap gap-2 sm:justify-end">{external ? <button type="button" onClick={() => void copyInvite(meeting)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-emerald-700 px-4 py-2 font-bold text-emerald-950 hover:bg-emerald-50"><Copy size={17}/>Copy Invite Link</button> : <button type="button" onClick={() => navigate(`/meeting/${meeting.room_slug}`)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800"><DoorOpen size={17}/>Enter Host Room</button>}{meeting.status === "scheduled" && <button type="button" disabled={busy} onClick={() => void updateStatus(meeting, "live")} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-emerald-700 px-4 py-2 font-bold text-emerald-950 hover:bg-emerald-50 disabled:opacity-50"><Radio size={17}/>Go Live</button>}{meeting.status === "live" && <button type="button" disabled={busy} onClick={() => void updateStatus(meeting, "ended")} className="min-h-12 rounded-xl border border-rose-300 px-4 py-2 font-bold text-rose-950 hover:bg-rose-50 disabled:opacity-50">End Session</button>}<button type="button" disabled={busy} onClick={() => void deleteMeeting(meeting)} aria-label={`Delete ${meeting.title}`} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-rose-300 px-4 py-2 font-bold text-rose-950 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={17}/>Delete</button></div></article>;
    })}</section>
  </div>;
}
