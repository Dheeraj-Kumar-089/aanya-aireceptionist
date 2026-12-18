import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Hand, LoaderCircle, Mic, MicOff, MonitorUp, Video, VideoOff } from "lucide-react";
import { NavigationShell } from "@/components/navigation/NavigationShell";
import { MeetingHostControls, type LiveMeeting, type MeetingRow } from "@/components/meeting/MeetingHostControls";
import { MeetingLobby } from "@/components/meeting/MeetingLobby";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { getOrganizationAccess } from "@/lib/organizationAccess";

type JitsiApi = {
  addEventListener: (event: string, callback: (payload?: any) => void) => void;
  executeCommand: (command: string, ...args: unknown[]) => void;
  dispose: () => void;
};

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi;
  }
}

const toolbarButtons = ["microphone", "camera", "desktop", "chat", "raisehand", "participants-pane", "tileview", "select-background", "recording", "closedcaptions", "settings", "hangup"];

export default function MeetingRoom() {
  const { roomSlug = "" } = useParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const frameRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<JitsiApi | null>(null);
  const jitsiParticipantId = useRef<string | null>(null);
  const leaveRoomRef = useRef<(fromJitsi?: boolean) => Promise<void>>(async () => {});
  const leaving = useRef(false);
  const [meeting, setMeeting] = useState<LiveMeeting | null>(null);
  const [participants, setParticipants] = useState<MeetingRow[]>([]);
  const [participantsLoaded, setParticipantsLoaded] = useState(false);
  const [selfParticipant, setSelfParticipant] = useState<MeetingRow | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inRoom, setInRoom] = useState(false);
  const [joinRequested, setJoinRequested] = useState(false);
  const [initialAudioMuted, setInitialAudioMuted] = useState(false);
  const [initialVideoMuted, setInitialVideoMuted] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [handRaised, setHandRaised] = useState(false);

  const refreshParticipants = useCallback(async () => {
    if (!meeting) return;
    const { data, error: queryError } = await supabase.from("meeting_participants").select("id,meeting_id,user_id,full_name,role,admission_status,hand_raised,joined_at").eq("meeting_id", meeting.id).order("joined_at");
    if (queryError) { setError(queryError.message); return; }
    const rows = (data ?? []) as MeetingRow[];
    setParticipants(rows);
    setParticipantsLoaded(true);
    const self = rows.find(row => row.user_id === user?.id) ?? null;
    setSelfParticipant(self);
    setHandRaised(Boolean(self?.hand_raised));
  }, [meeting, user?.id]);

  useEffect(() => {
    if (!user?.id || !roomSlug) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      const { data: meetingData, error: meetingError } = await supabase.from("live_meetings").select("id,organization_id,title,room_slug,status,waiting_room_enabled,is_locked,mute_on_entry").eq("room_slug", roomSlug).maybeSingle();
      if (!active) return;
      if (meetingError || !meetingData) {
        setError(meetingError?.message ?? "This meeting was not found or you are not a member of its organization.");
        setLoading(false);
        return;
      }
      const [staffAccess, membership] = await Promise.all([
        getOrganizationAccess(user.id).catch(() => null),
        supabase.from("organization_clients").select("id").eq("organization_id", meetingData.organization_id).eq("client_user_id", user.id).maybeSingle(),
      ]);
      if (!active) return;
      const sameOrgStaff = staffAccess?.organizationId === meetingData.organization_id;
      const client = membership.data !== null && !membership.error;
      if (!sameOrgStaff && !client) {
        setError("You need to be an active member of this organization to join this meeting.");
        setLoading(false);
        return;
      }
      const host = sameOrgStaff && (staffAccess.roles.includes("Master Admin") || staffAccess.roles.includes("Instructors/Coaches"));
      setMeeting(meetingData as LiveMeeting);
      setIsHost(host);
      setIsClient(client);
      setAuthorized(true);
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [user?.id, roomSlug]);

  useEffect(() => {
    if (!meeting) return;
    void refreshParticipants();
    const channel = supabase.channel(`live-meeting-${meeting.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "meeting_participants", filter: `meeting_id=eq.${meeting.id}` }, () => { void refreshParticipants(); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "live_meetings", filter: `id=eq.${meeting.id}` }, payload => {
        if (payload.new) setMeeting(current => current ? { ...current, ...(payload.new as Partial<LiveMeeting>) } : current);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [meeting?.id, refreshParticipants]);

  useEffect(() => {
    if (!joinRequested || !selfParticipant || selfParticipant.admission_status !== "admitted" || !meeting) return;
    setInRoom(true);
  }, [joinRequested, selfParticipant, meeting]);

  useEffect(() => {
    if (meeting?.status === "ended") navigate("/dashboard", { replace: true });
  }, [meeting?.status, navigate]);

  const joinMeeting = async (devices: { audioEnabled: boolean; videoEnabled: boolean }) => {
    if (!meeting || !user || !profile || meeting.is_locked && !isHost) return;
    if (meeting.status !== "live") { setError("This meeting is not currently live."); return; }
    setBusy(true);
    setError("");
    const existing = selfParticipant;
    if (existing?.admission_status === "denied" || existing?.admission_status === "removed") {
      setError(existing.admission_status === "denied" ? "Your request to join was declined. Please contact your instructor." : "You have been removed from this session.");
      setBusy(false);
      return;
    }
    const admission = existing?.admission_status === "admitted" || existing?.admission_status === "waiting"
      ? existing.admission_status
      : isHost || !meeting.waiting_room_enabled ? "admitted" : "waiting";
    const hostRole = isHost ? "host" : isClient ? "client" : "member";
    const { data, error: joinError } = await supabase.from("meeting_participants").upsert({ meeting_id: meeting.id, user_id: user.id, full_name: profile.full_name || "Member", role: hostRole, admission_status: admission, hand_raised: existing?.hand_raised ?? false }, { onConflict: "meeting_id,user_id", ignoreDuplicates: true }).select("id,meeting_id,user_id,full_name,role,admission_status,hand_raised,joined_at").single();
    setBusy(false);
    if (joinError || !data) { setError(joinError?.message ?? "Unable to join this meeting. Please try again."); return; }
    leaving.current = false;
    setInitialAudioMuted(!devices.audioEnabled || (!isHost && meeting.mute_on_entry));
    setInitialVideoMuted(!devices.videoEnabled);
    setSelfParticipant(data as MeetingRow);
    setJoinRequested(true);
    await refreshParticipants();
  };

  const updateParticipant = async (participant: MeetingRow, admission_status: string) => {
    const { error: updateError } = await supabase.from("meeting_participants").update({ admission_status }).eq("id", participant.id).eq("meeting_id", meeting!.id);
    if (updateError) setError(updateError.message);
    else { setError(""); await refreshParticipants(); }
  };

  const admitAll = async () => {
    const { error: updateError } = await supabase.from("meeting_participants").update({ admission_status: "admitted" }).eq("meeting_id", meeting!.id).eq("admission_status", "waiting");
    if (updateError) setError(updateError.message); else { setError(""); await refreshParticipants(); }
  };

  const toggleWaitingRoom = async () => {
    if (!meeting) return;
    const next = !meeting.waiting_room_enabled;
    const { error: updateError } = await supabase.from("live_meetings").update({ waiting_room_enabled: next }).eq("id", meeting.id);
    if (updateError) { setError(updateError.message); return; }
    setMeeting({ ...meeting, waiting_room_enabled: next });
    if (!next) await admitAll();
  };

  const toggleLock = async () => {
    if (!meeting) return;
    const next = !meeting.is_locked;
    const { error: updateError } = await supabase.from("live_meetings").update({ is_locked: next }).eq("id", meeting.id);
    if (updateError) setError(updateError.message); else setMeeting({ ...meeting, is_locked: next });
  };

  const endMeeting = async () => {
    if (!meeting) return;
    setBusy(true);
    const { error: updateError } = await supabase.from("live_meetings").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", meeting.id);
    setBusy(false);
    if (updateError) setError(updateError.message); else { setMeeting({ ...meeting, status: "ended" }); navigate("/dashboard", { replace: true }); }
  };

  const leaveRoom = useCallback(async (fromJitsi = false) => {
    if (leaving.current) return;
    leaving.current = true;
    if (selfParticipant) {
      await supabase.from("meeting_participants").delete().eq("id", selfParticipant.id).eq("user_id", user?.id);
    }
    if (!fromJitsi) apiRef.current?.executeCommand("hangup");
    setInRoom(false);
    setJoinRequested(false);
    navigate("/dashboard", { replace: true });
  }, [selfParticipant, user?.id, navigate]);
  leaveRoomRef.current = leaveRoom;

  useEffect(() => {
    if (inRoom && selfParticipant && selfParticipant.admission_status !== "admitted") void leaveRoom();
  }, [inRoom, selfParticipant, leaveRoom]);

  useEffect(() => {
    if (!inRoom || !meeting || !profile || !frameRef.current) return;
    let cancelled = false;
    const mount = () => {
      const ExternalApi = window.JitsiMeetExternalAPI;
      if (cancelled || !ExternalApi || !frameRef.current) return;
      const api = new ExternalApi("meet.jit.si", {
        roomName: meeting.room_slug,
        parentNode: frameRef.current,
        width: "100%",
        height: "100%",
        userInfo: { displayName: profile.full_name || "Member" },
        configOverwrite: {
          startWithAudioMuted: initialAudioMuted,
          startWithVideoMuted: initialVideoMuted,
          prejoinPageEnabled: false,
          toolbarButtons,
        },
        interfaceConfigOverwrite: { APP_NAME: "livelyLife", SHOW_JITSI_WATERMARK: false, SHOW_BRAND_WATERMARK: false, SHOW_POWERED_BY: false },
      });
      apiRef.current = api;
      api.addEventListener("videoConferenceJoined", event => { jitsiParticipantId.current = event?.id ?? null; });
      api.addEventListener("raiseHandUpdated", event => {
        if (event?.id !== jitsiParticipantId.current || typeof event?.handRaised !== "boolean" || !user?.id) return;
        setHandRaised(event.handRaised);
        void supabase.from("meeting_participants").update({ hand_raised: event.handRaised }).eq("meeting_id", meeting.id).eq("user_id", user.id);
      });
      api.addEventListener("audioMuteStatusChanged", event => setAudioMuted(Boolean(event?.muted)));
      api.addEventListener("videoMuteStatusChanged", event => setVideoMuted(Boolean(event?.muted)));
      api.addEventListener("videoConferenceLeft", () => { void leaveRoomRef.current(true); });
    };
    if (window.JitsiMeetExternalAPI) mount();
    else {
      let script = document.querySelector<HTMLScriptElement>('script[data-livelylife-jitsi="true"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://meet.jit.si/external_api.js";
        script.async = true;
        script.dataset.livelylifeJitsi = "true";
        document.body.appendChild(script);
      }
      script.addEventListener("load", mount, { once: true });
      script.addEventListener("error", () => { if (!cancelled) setError("The live meeting service could not be loaded. Please try again."); }, { once: true });
    }
    return () => { cancelled = true; apiRef.current?.dispose(); apiRef.current = null; jitsiParticipantId.current = null; if (frameRef.current) frameRef.current.innerHTML = ""; };
  }, [inRoom, meeting?.id, profile?.full_name, user?.id, initialAudioMuted, initialVideoMuted]);

  const toggleHand = async () => {
    if (!selfParticipant) return;
    const next = !handRaised;
    setHandRaised(next);
    apiRef.current?.executeCommand("toggleRaiseHand");
    const { error: handError } = await supabase.from("meeting_participants").update({ hand_raised: next }).eq("id", selfParticipant.id).eq("user_id", user!.id);
    if (handError) { setHandRaised(!next); setError(handError.message); }
  };

  if (loading) return <NavigationShell><div className="grid min-h-[60dvh] place-items-center pb-[env(safe-area-inset-bottom)]"><p className="flex items-center gap-3 text-lg font-bold text-emerald-950"><LoaderCircle className="h-6 w-6 animate-spin"/>Loading your session…</p></div></NavigationShell>;

  return <NavigationShell><div className="w-full space-y-5 overflow-x-hidden pb-[env(safe-area-inset-bottom)]">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#123f36] p-5 text-white sm:p-6">
      <div><p className="text-sm font-extrabold uppercase tracking-[.15em] text-emerald-200">livelyLife live session</p><h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{meeting?.title ?? "Meeting"}</h1><p className="mt-1 text-sm text-emerald-100">{profile?.full_name ?? ""}{isHost ? " · Host" : ""}</p></div>
      <button type="button" onClick={() => navigate("/dashboard")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/20"><ArrowLeft size={17}/>Back to dashboard</button>
    </header>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-base font-semibold text-rose-900">{error}</p>}
    {!authorized || !meeting ? <section className="rounded-2xl border border-rose-200 bg-white p-6"><h2 className="text-xl font-extrabold text-slate-950">Meeting unavailable</h2><p className="mt-2 text-base text-slate-700">{error || "You do not have permission to open this meeting."}</p></section> : meeting.status === "ended" ? <section className="rounded-2xl border border-emerald-100 bg-white p-8 text-center"><h2 className="text-2xl font-extrabold text-slate-950">This session has ended</h2><p className="mt-2 text-slate-700">You’re being returned to your dashboard.</p></section> : meeting.status === "scheduled" ? <section className="rounded-2xl border border-emerald-100 bg-white p-8 text-center"><h2 className="text-2xl font-extrabold text-slate-950">This session has not started yet</h2><p className="mt-2 text-slate-700">Please return when your instructor starts the session.</p></section> : <div className="flex w-full flex-col items-stretch gap-5 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1 space-y-4">
        {!inRoom && joinRequested && selfParticipant?.admission_status === "waiting" && <section aria-live="polite" className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center sm:p-12"><div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-amber-200 text-amber-950"><LoaderCircle className="h-8 w-8 animate-spin"/></div><h2 className="mt-5 text-2xl font-extrabold text-slate-950">You’re in the waiting room</h2><p className="mx-auto mt-3 max-w-2xl text-lg leading-7 text-slate-800">Waiting for your instructor to admit you into the session...</p></section>}
        {!inRoom && joinRequested && ["denied", "removed"].includes(selfParticipant?.admission_status ?? "") && <section className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center"><h2 className="text-2xl font-extrabold text-rose-950">{selfParticipant?.admission_status === "denied" ? "Your request was declined" : "You were removed from the session"}</h2><button type="button" onClick={() => navigate("/dashboard")} className="mt-5 min-h-12 rounded-xl bg-emerald-700 px-5 py-3 text-base font-extrabold text-white hover:bg-emerald-800">Return to dashboard</button></section>}
        {!inRoom && !joinRequested && !participantsLoaded && <section role="status" className="grid min-h-64 place-items-center rounded-2xl border border-emerald-100 bg-white p-8"><span className="flex items-center gap-3 text-lg font-bold text-emerald-950"><LoaderCircle className="h-6 w-6 animate-spin"/>Checking your session…</span></section>}
        {!inRoom && !joinRequested && participantsLoaded && <MeetingLobby displayName={profile?.full_name || "Member"} waitingRoomEnabled={meeting.waiting_room_enabled} muteOnEntry={meeting.mute_on_entry} isHost={isHost} isLocked={meeting.is_locked && !isHost} onJoin={devices => void joinMeeting(devices)}/>}
        {inRoom && <section className="overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-lg"><div ref={frameRef} className="aspect-video min-h-[50dvh] w-full lg:h-[75dvh] lg:aspect-auto"/><div className="grid grid-cols-3 gap-2 bg-[#123f36] p-3 sm:flex sm:flex-wrap sm:justify-center sm:gap-3 sm:p-5">
          <button type="button" onClick={() => apiRef.current?.executeCommand("toggleAudio")} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 py-3 text-sm font-extrabold sm:px-4 sm:text-base ${audioMuted ? "bg-rose-700 text-white hover:bg-rose-800" : "bg-white text-emerald-950 hover:bg-emerald-50"}`}>{audioMuted ? <MicOff size={19}/> : <Mic size={19}/>} {audioMuted ? "Unmute" : "Mute"}</button>
          <button type="button" onClick={() => apiRef.current?.executeCommand("toggleVideo")} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 py-3 text-sm font-extrabold sm:px-4 sm:text-base ${videoMuted ? "bg-rose-700 text-white hover:bg-rose-800" : "bg-white text-emerald-950 hover:bg-emerald-50"}`}>{videoMuted ? <VideoOff size={19}/> : <Video size={19}/>} {videoMuted ? "Start Video" : "Stop Video"}</button>
          <button type="button" onClick={() => apiRef.current?.executeCommand("toggleShareScreen")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-2 py-3 text-sm font-extrabold text-emerald-950 hover:bg-emerald-50 sm:px-4 sm:text-base"><MonitorUp size={19}/>Share Screen</button>
          <button type="button" aria-pressed={handRaised} onClick={() => void toggleHand()} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 py-3 text-sm font-extrabold sm:px-4 sm:text-base ${handRaised ? "bg-amber-300 text-amber-950 hover:bg-amber-400" : "bg-white text-emerald-950 hover:bg-emerald-50"}`}><Hand size={19}/>{handRaised ? "Lower Hand" : "Raise Hand"}</button>
          <button type="button" onClick={() => void leaveRoom()} className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-rose-700 px-5 py-3 text-sm font-extrabold text-white hover:bg-rose-800 min-[390px]:col-span-1 sm:text-base">Leave</button>
        </div></section>}
      </div>
      {isHost && <MeetingHostControls meeting={meeting} participants={participants} busy={busy} onAdmit={person => void updateParticipant(person, "admitted")} onAdmitAll={() => void admitAll()} onDeny={person => void updateParticipant(person, "denied")} onRemove={person => void updateParticipant(person, "removed")} onToggleWaitingRoom={() => void toggleWaitingRoom()} onToggleLock={() => void toggleLock()} onEndMeeting={() => void endMeeting()}/>}
    </div>}
  </div></NavigationShell>;
}
