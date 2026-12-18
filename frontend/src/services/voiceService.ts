type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

let activeAudio: HTMLAudioElement | null = null;

/** Check if the browser supports live English speech recognition. */
export function isVoiceInputSupported(): boolean {
  const win = window as any;
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

/**
 * Listen to one spoken sentence from the caller in Indian English (en-IN).
 * Returns a stop() function so the caller can cancel anytime.
 */
export function listenOnce(options: {
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): () => void {
  const win = window as any;
  const SpeechRecognition: SpeechRecognitionCtor | undefined =
    win.SpeechRecognition || win.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    options.onError(
      "Microphone voice-to-text is not supported in this browser. Please type your message instead."
    );
    options.onEnd();
    return () => {};
  }

  const recognition = new SpeechRecognition();
  recognition.lang = "en-IN";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event: any) => {
    const transcript = event?.results?.[0]?.[0]?.transcript?.trim() || "";
    if (transcript) {
      options.onTranscript(transcript);
    }
  };

  recognition.onerror = (event: any) => {
    const err = event?.error || "unknown";
    if (err === "not-allowed") {
      options.onError("Microphone permission was denied. Please allow mic access or type below.");
    } else if (err !== "aborted") {
      options.onError("Could not hear clearly. Please try speaking again or type your message.");
    }
  };

  recognition.onend = () => {
    options.onEnd();
  };

  recognition.start();
  return () => {
    try {
      recognition.stop();
    } catch {
      // Ignore if already stopped
    }
  };
}

/**
 * Start raw 16kHz PCM mic capture using /pcm-worklet.js.
 * Ready to forward audio chunks to an Amazon Transcribe WebSocket stream.
 */
export async function startPcmCapture(
  onChunk: (pcmBuffer: ArrayBuffer) => void
): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const audioCtx = new AudioContext();
  await audioCtx.audioWorklet.addModule("/pcm-worklet.js");

  const source = audioCtx.createMediaStreamSource(stream);
  const worklet = new AudioWorkletNode(audioCtx, "pcm-processor");
  worklet.port.onmessage = (event) => {
    if (event.data instanceof ArrayBuffer) {
      onChunk(event.data);
    }
  };

  source.connect(worklet);

  return () => {
    worklet.disconnect();
    source.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    void audioCtx.close();
  };
}

/** Stop any currently playing voice reply. */
export function stopSpeaking(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Speak Anaya's reply aloud.
 * Uses Amazon Polly audio (audioBase64/audioUrl) when provided by the backend,
 * and falls back to the browser's Indian English voice otherwise.
 */
export function speakReply(
  text: string,
  options?: { audioBase64?: string; audioUrl?: string; muted?: boolean }
): void {
  stopSpeaking();
  if (options?.muted || !text.trim()) return;

  if (options?.audioUrl || options?.audioBase64) {
    const src = options.audioUrl
      ? options.audioUrl
      : `data:audio/mp3;base64,${options.audioBase64}`;
    activeAudio = new Audio(src);
    void activeAudio.play().catch(() => {
      // Fallback to browser voice if audio playback is blocked
      speakWithBrowser(text);
    });
    return;
  }

  speakWithBrowser(text);
}

function speakWithBrowser(text: string): void {
  if (!("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-IN";
  utterance.rate = 0.95;

  const voices = window.speechSynthesis.getVoices();
  const indianVoice =
    voices.find((v) => v.lang.toLowerCase().includes("en-in")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en"));
  if (indianVoice) {
    utterance.voice = indianVoice;
  }

  window.speechSynthesis.speak(utterance);
}
