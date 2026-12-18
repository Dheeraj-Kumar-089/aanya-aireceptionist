import { useState } from "react";
import { ChevronDown, ChevronUp, DoorOpen, Hand, LockKeyhole, ShieldCheck, UserRoundX, Users, XCircle } from "lucide-react";

export type MeetingRow = { id: string; meeting_id: string; user_id: string; full_name: string; role: string; admission_status: string; hand_raised: boolean; joined_at: string };
export type LiveMeeting = { id: string; organization_id: string; title: string; room_slug: string; status: string; waiting_room_enabled: boolean; is_locked: boolean; mute_on_entry: boolean };

type Props = {
  meeting: LiveMeeting;
  participants: MeetingRow[];
  busy: boolean;
  onAdmit: (participant: MeetingRow) => void;
  onAdmitAll: () => void;
  onDeny: (participant: MeetingRow) => void;
  onRemove: (participant: MeetingRow) => void;
  onToggleWaitingRoom: () => void;
  onToggleLock: () => void;
  onEndMeeting: () => void;
};

export function MeetingHostControls({ meeting, participants, busy, onAdmit, onAdmitAll, onDeny, onRemove, onToggleWaitingRoom, onToggleLock, onEndMeeting }: Props) {
  const [open, setOpen] = useState(true);
  const waiting = participants.filter(person => person.admission_status === "waiting");
  const admitted = participants.filter(person => person.admission_status === "admitted");

  return <aside className={`flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm lg:max-h-[75dvh] ${open ? "lg:w-[360px]" : "lg:w-[68px]"}`} aria-label="Host controls and waiting room">
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-emerald-50 p-4">
      {open && <div><p className="text-xs font-extrabold uppercase tracking-widest text-emerald-900">Session host</p><h2 className="mt-1 text-lg font-extrabold text-slate-950">Host Controls &amp; Waiting Room</h2></div>}
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-label={open ? "Collapse host controls" : "Expand host controls"} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-emerald-950 shadow-sm hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">{open ? <ChevronDown size={21}/> : <ChevronUp size={21}/>}</button>
    </div>
    {open && <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
      <section aria-labelledby="waiting-queue-title">
        <div className="flex items-center justify-between gap-2"><h3 id="waiting-queue-title" className="flex items-center gap-2 text-base font-extrabold text-slate-950"><Users size={18}/>Waiting room <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-950">{waiting.length}</span></h3>{waiting.length > 0 && <button type="button" disabled={busy} onClick={onAdmitAll} className="min-h-10 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50">Admit All</button>}</div>
        <div className="mt-3 space-y-2">{waiting.map(person => <article key={person.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3"><div className="flex items-center justify-between gap-2"><strong className="break-words text-base text-slate-950">{person.full_name}</strong><span className="text-xs font-bold uppercase text-amber-950">Waiting</span></div><div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => onAdmit(person)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"><DoorOpen size={16}/>Admit</button><button type="button" disabled={busy} onClick={() => onDeny(person)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50"><XCircle size={16}/>Deny</button></div></article>)}{waiting.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">No one is waiting to join.</p>}</div>
      </section>

      <section aria-labelledby="active-roster-title">
        <h3 id="active-roster-title" className="flex items-center gap-2 text-base font-extrabold text-slate-950"><ShieldCheck size={18}/>Active participants <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-sm text-emerald-950">{admitted.length}</span></h3>
        <div className="mt-3 space-y-2">{admitted.map(person => <article key={person.id} className={`rounded-xl border p-3 ${person.hand_raised ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}><div className="flex items-center justify-between gap-2"><strong className="break-words text-base text-slate-950">{person.full_name}{person.role === "host" ? " · Host" : ""}</strong>{person.hand_raised && <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-2 py-1 text-xs font-extrabold text-amber-950"><Hand size={14}/>Hand raised</span>}</div><p className="mt-1 text-xs font-semibold capitalize text-slate-600">{person.role}</p>{person.role !== "host" && <button type="button" disabled={busy} onClick={() => onRemove(person)} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50"><UserRoundX size={16}/>Remove from Session</button>}</article>)}{admitted.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">No active participants yet.</p>}</div>
      </section>

      <section aria-labelledby="room-security-title" className="space-y-2 border-t border-slate-200 pt-4">
        <h3 id="room-security-title" className="text-base font-extrabold text-slate-950">Room security</h3>
        <button type="button" disabled={busy} aria-pressed={meeting.waiting_room_enabled} onClick={onToggleWaitingRoom} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50"><span className="font-bold text-slate-900">Waiting Room</span><span className={`rounded-full px-3 py-1 text-sm font-extrabold ${meeting.waiting_room_enabled ? "bg-emerald-100 text-emerald-950" : "bg-slate-200 text-slate-800"}`}>{meeting.waiting_room_enabled ? "On" : "Off"}</span></button>
        <button type="button" disabled={busy} aria-pressed={meeting.is_locked} onClick={onToggleLock} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50"><span className="flex items-center gap-2 font-bold text-slate-900"><LockKeyhole size={17}/>Lock Meeting</span><span className={`rounded-full px-3 py-1 text-sm font-extrabold ${meeting.is_locked ? "bg-rose-100 text-rose-950" : "bg-slate-200 text-slate-800"}`}>{meeting.is_locked ? "Locked" : "Unlocked"}</span></button>
        <button type="button" disabled={busy || meeting.status === "ended"} onClick={onEndMeeting} className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-3 text-base font-extrabold text-white hover:bg-rose-800 disabled:opacity-50"><XCircle size={19}/>End Meeting for All</button>
      </section>
    </div>}
  </aside>;
}
