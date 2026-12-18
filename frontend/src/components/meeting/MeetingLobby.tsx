import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, LoaderCircle, Mic, MicOff, ShieldCheck, Video } from "lucide-react";

type Props = {
  displayName: string;
  waitingRoomEnabled: boolean;
  muteOnEntry: boolean;
  isHost: boolean;
  isLocked: boolean;
  onJoin: (devices: { audioEnabled: boolean; videoEnabled: boolean }) => void;
};

export function MeetingLobby({ displayName, waitingRoomEnabled, muteOnEntry, isHost, isLocked, onJoin }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [checkingDevices, setCheckingDevices] = useState(true);
  const [deviceError, setDeviceError] = useState("");

  useEffect(() => {
    let active = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setDeviceError("Camera and microphone access is not available in this browser.");
      setCheckingDevices(false);
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then(stream => {
      if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCheckingDevices(false);
    }).catch(() => {
      if (active) {
        setDeviceError("Camera or microphone permission was not granted. You can still join with both devices off.");
        setAudioEnabled(false);
        setVideoEnabled(false);
        setCheckingDevices(false);
      }
    });
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    streamRef.current?.getAudioTracks().forEach(track => { track.enabled = audioEnabled; });
    streamRef.current?.getVideoTracks().forEach(track => { track.enabled = videoEnabled; });
  }, [audioEnabled, videoEnabled]);

  return <main className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1.25fr_.75fr]">
    <section className="overflow-hidden rounded-[28px] border border-emerald-200 bg-[#123f36] shadow-xl">
      <div className="relative aspect-video bg-slate-950">
        <video ref={videoRef} autoPlay playsInline muted aria-label="Your camera preview" className={`h-full w-full object-cover ${videoEnabled ? "" : "hidden"}`} />
        {!videoEnabled && <div className="absolute inset-0 grid place-items-center bg-[#153e37] text-center text-white"><span><CameraOff className="mx-auto h-12 w-12"/><span className="mt-3 block text-lg font-bold">Camera is off</span></span></div>}
        {checkingDevices && <div className="absolute inset-0 grid place-items-center bg-slate-950/80 text-white"><span className="flex items-center gap-3 text-lg font-bold"><LoaderCircle className="h-6 w-6 animate-spin"/>Checking your devices…</span></div>}
        <div className="absolute bottom-3 left-3 rounded-xl bg-black/70 px-3 py-2 text-sm font-bold text-white">{displayName}</div>
      </div>
      <div className="flex flex-wrap items-center gap-3 bg-[#123f36] p-4 text-white sm:p-5">
        <button type="button" aria-pressed={audioEnabled} onClick={() => setAudioEnabled(value => !value)} className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-4 py-3 text-base font-extrabold transition ${audioEnabled ? "bg-white text-emerald-950 hover:bg-emerald-50" : "bg-rose-700 text-white hover:bg-rose-800"}`}>
          {audioEnabled ? <Mic size={20}/> : <MicOff size={20}/>}Microphone {audioEnabled ? "On" : "Off"}
        </button>
        <button type="button" aria-pressed={videoEnabled} onClick={() => setVideoEnabled(value => !value)} className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-4 py-3 text-base font-extrabold transition ${videoEnabled ? "bg-white text-emerald-950 hover:bg-emerald-50" : "bg-rose-700 text-white hover:bg-rose-800"}`}>
          {videoEnabled ? <Camera size={20}/> : <CameraOff size={20}/>}Camera {videoEnabled ? "On" : "Off"}
        </button>
      </div>
    </section>

    <section className="flex flex-col rounded-[28px] border border-emerald-100 bg-white p-6 shadow-sm sm:p-8">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-900"><Video size={26}/></div>
      <p className="mt-5 text-sm font-extrabold uppercase tracking-[.16em] text-emerald-800">livelyLife live session</p>
      <h1 className="mt-2 text-3xl font-extrabold leading-tight text-slate-950">Check your devices before joining</h1>
      <p className="mt-3 text-lg leading-7 text-slate-700">You’ll join as <strong>{displayName}</strong>. Your instructor can help you once you’re in the session.</p>
      <div className="mt-5 space-y-3 rounded-2xl bg-emerald-50 p-4 text-slate-800">
        <p className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800"/><span>{waitingRoomEnabled ? "You’ll wait here until your instructor admits you." : isHost ? "You’ll enter as the session host." : "You’ll enter the session directly."}</span></p>
        {muteOnEntry && !isHost && <p className="flex items-start gap-3"><MicOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"/><span>Your microphone will start muted by the host’s settings. You can unmute after joining.</span></p>}
      </div>
      {deviceError && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950">{deviceError}</p>}
      <button type="button" disabled={isLocked || checkingDevices} onClick={() => onJoin({ audioEnabled, videoEnabled })} className="mt-auto inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-4 text-lg font-extrabold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700">
        {isLocked ? "Meeting is locked" : checkingDevices ? "Checking devices…" : "Join Session"}
      </button>
    </section>
  </main>;
}
