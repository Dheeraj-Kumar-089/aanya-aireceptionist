import { useCallback, useEffect, useRef, useState } from "react";
import { sendVoiceWav, wsUrl } from "@/services/triageService";
import type { ChatApiResponse, VoiceLanguage } from "@/types";

export type VoicePipelineMode = "aws-ws" | "wav-http" | "browser-speech";

export interface PlayReplyAudioOptions {
  audioUrl?: string | null;
  allowBargeIn?: boolean;
  allowTtsFallback?: boolean;
}

type VadWorkletMessage =
  | {
      type: "speech_start";
      reason: "speech" | "barge_in";
      rms: number;
      noiseFloor: number;
    }
  | {
      type: "speech_end";
      durationMs: number;
      silenceMs: number;
      rms: number;
    }
  | {
      type: "vad_level";
      rms: number;
      noiseFloor: number;
      speaking: boolean;
    };

interface UseAanyaVoiceOptions {
  sessionId: string | null;
  language: VoiceLanguage;
  voiceOutputEnabled: boolean;
  onVoiceTurnResult: (
    data: ChatApiResponse & { transcript?: string; isInterrupt?: boolean }
  ) => void;
  onTranscriptFallback: (transcript: string) => void;
  onError: (message: string) => void;
  enableVad?: boolean;
  autoRestartOnBargeIn?: boolean;
  autoContinueAfterReply?: boolean;
  silenceMs?: number;
}

function encodePcm16ToWav(pcmChunks: ArrayBuffer[], sampleRate = 16000): Blob {
  const totalBytes = pcmChunks.reduce((sum, buf) => sum + buf.byteLength, 0);
  const buffer = new ArrayBuffer(44 + totalBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalBytes, true);

  let offset = 44;
  for (const chunk of pcmChunks) {
    new Uint8Array(buffer, offset, chunk.byteLength).set(new Uint8Array(chunk));
    offset += chunk.byteLength;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function useAanyaVoice({
  sessionId,
  language,
  voiceOutputEnabled,
  onVoiceTurnResult,
  onTranscriptFallback,
  onError,
  enableVad = true,
  autoRestartOnBargeIn = true,
  autoContinueAfterReply = false,
  silenceMs = 1000,
}: UseAanyaVoiceOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [partialTranscript, setPartialTranscript] = useState("");
  const [voiceMode, setVoiceMode] = useState<VoicePipelineMode>("aws-ws");

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const utteranceGenRef = useRef(0);

  const wsRef = useRef<WebSocket | null>(null);
  const awaitingWsResponseRef = useRef(false);
  const processingTimerRef = useRef<number | null>(null);
  const listenGenRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const pcmChunksRef = useRef<ArrayBuffer[]>([]);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  // Monitor-only AudioWorklet refs for hands-free barge-in during playback
  const bargeInCtxRef = useRef<AudioContext | null>(null);
  const bargeInStreamRef = useRef<MediaStream | null>(null);
  const bargeInNodeRef = useRef<AudioWorkletNode | null>(null);
  const bargeInGenRef = useRef(0);

  // Refs prevent stale closures inside AudioWorklet / audio event callbacks
  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const partialTranscriptRef = useRef("");
  const prevLanguageRef = useRef<VoiceLanguage>(language);
  const autoRestartOnBargeInRef = useRef(autoRestartOnBargeIn);
  const autoContinueAfterReplyRef = useRef(autoContinueAfterReply);
  const continuousTurnActiveRef = useRef(false);
  const autoRestartTimerRef = useRef<number | null>(null);
  const voiceModeRef = useRef<VoicePipelineMode>("aws-ws");
  const startListeningRef = useRef<() => Promise<void>>(async () => {});
  const stopListeningRef = useRef<(options?: { endConversation?: boolean }) => Promise<void>>(async () => {});

  useEffect(() => {
    partialTranscriptRef.current = partialTranscript;
  }, [partialTranscript]);

  useEffect(() => {
    autoRestartOnBargeInRef.current = autoRestartOnBargeIn;
  }, [autoRestartOnBargeIn]);

  useEffect(() => {
    autoContinueAfterReplyRef.current = autoContinueAfterReply;
    if (!autoContinueAfterReply && autoRestartTimerRef.current !== null) {
      window.clearTimeout(autoRestartTimerRef.current);
      autoRestartTimerRef.current = null;
    }
  }, [autoContinueAfterReply]);

  const clearAutoRestartTimer = useCallback(() => {
    if (autoRestartTimerRef.current !== null) {
      window.clearTimeout(autoRestartTimerRef.current);
      autoRestartTimerRef.current = null;
    }
  }, []);

  const scheduleAutoRestart = useCallback(() => {
    clearAutoRestartTimer();
    if (
      !autoContinueAfterReplyRef.current ||
      !continuousTurnActiveRef.current ||
      isListeningRef.current ||
      isSpeakingRef.current ||
      (typeof document !== "undefined" &&
        (document.hidden || !document.hasFocus()))
    ) {
      return;
    }
    autoRestartTimerRef.current = window.setTimeout(() => {
      autoRestartTimerRef.current = null;
      if (
        !autoContinueAfterReplyRef.current ||
        !continuousTurnActiveRef.current ||
        isListeningRef.current ||
        isSpeakingRef.current ||
        (typeof document !== "undefined" &&
          (document.hidden || !document.hasFocus()))
      ) {
        return;
      }
      void startListeningRef.current();
    }, 350);
  }, [clearAutoRestartTimer]);

  const stopBargeInMonitor = useCallback(() => {
    bargeInGenRef.current += 1;
    if (bargeInNodeRef.current) {
      bargeInNodeRef.current.port.onmessage = null;
      bargeInNodeRef.current.disconnect();
      bargeInNodeRef.current = null;
    }
    if (bargeInCtxRef.current) {
      void bargeInCtxRef.current.close().catch(() => {});
      bargeInCtxRef.current = null;
    }
    if (bargeInStreamRef.current) {
      bargeInStreamRef.current.getTracks().forEach((t) => t.stop());
      bargeInStreamRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    utteranceGenRef.current += 1;
    stopBargeInMonitor();
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
  }, [stopBargeInMonitor]);

  const startBargeInMonitor = useCallback(async () => {
    if (
      !enableVad ||
      isListeningRef.current ||
      !isSpeakingRef.current ||
      (typeof document !== "undefined" &&
        (document.hidden || !document.hasFocus())) ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined"
    ) {
      return;
    }

    stopBargeInMonitor();
    const myGen = bargeInGenRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (
        myGen !== bargeInGenRef.current ||
        !isSpeakingRef.current ||
        isListeningRef.current
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const ctx = new AudioContext();
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      await ctx.audioWorklet.addModule("/pcm-worklet.js");

      if (
        myGen !== bargeInGenRef.current ||
        !isSpeakingRef.current ||
        isListeningRef.current
      ) {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => {});
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(ctx, "pcm-16k-processor");
      workletNode.port.postMessage({
        type: "vad_config",
        enabled: true,
        emitPcm: false,
        assistantSpeaking: true,
        silenceMs,
      });

      workletNode.port.onmessage = (
        event: MessageEvent<ArrayBuffer | VadWorkletMessage>
      ) => {
        const data = event.data;
        if (!data || typeof data !== "object" || data instanceof ArrayBuffer) {
          return;
        }
        if (data.type === "speech_start" && data.reason === "barge_in") {
          if (
            typeof document !== "undefined" &&
            (document.hidden || !document.hasFocus())
          ) {
            stopBargeInMonitor();
            return;
          }
          stopSpeaking();
          if (autoRestartOnBargeInRef.current && !isListeningRef.current) {
            void startListeningRef.current();
          }
        }
      };

      source.connect(workletNode);
      workletNode.connect(ctx.destination);

      bargeInStreamRef.current = stream;
      bargeInCtxRef.current = ctx;
      bargeInNodeRef.current = workletNode;
    } catch {
      // Silently skip barge-in monitor if mic access isn't available
    }
  }, [enableVad, silenceMs, stopBargeInMonitor, stopSpeaking]);

  const speakWithBrowserFallback = useCallback(
    (text: string, lang?: string, allowBargeIn = true) => {
      if (
        !voiceOutputEnabled ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        !text.trim()
      ) {
        stopBargeInMonitor();
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const myUtteranceGen = utteranceGenRef.current + 1;
      utteranceGenRef.current = myUtteranceGen;

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang =
        lang === "hi-IN" || (language === "hi-IN" && !lang) ? "hi-IN" : "en-IN";
      utterance.rate = 0.96;
      utterance.onstart = () => {
        if (utteranceGenRef.current !== myUtteranceGen) return;
        isSpeakingRef.current = true;
        setIsSpeaking(true);
        if (allowBargeIn) {
          void startBargeInMonitor();
        }
      };
      utterance.onend = () => {
        if (utteranceGenRef.current !== myUtteranceGen) return;
        stopBargeInMonitor();
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        if (allowBargeIn) {
          scheduleAutoRestart();
        }
      };
      utterance.onerror = () => {
        if (utteranceGenRef.current !== myUtteranceGen) return;
        stopBargeInMonitor();
        isSpeakingRef.current = false;
        setIsSpeaking(false);
      };
      window.speechSynthesis.speak(utterance);
    },
    [
      language,
      scheduleAutoRestart,
      startBargeInMonitor,
      stopBargeInMonitor,
      voiceOutputEnabled,
    ]
  );

  const playReplyAudio = useCallback(
    (
      audioBase64: string | null | undefined,
      fallbackText: string,
      lang?: string,
      options?: PlayReplyAudioOptions
    ) => {
      if (!voiceOutputEnabled) return;

      const allowBargeIn = options?.allowBargeIn ?? true;
      const allowTtsFallback = options?.allowTtsFallback ?? true;
      const externalUrl = options?.audioUrl?.trim() || "";

      stopSpeaking();

      const fallbackOrStop = () => {
        stopSpeaking();
        if (allowTtsFallback) {
          speakWithBrowserFallback(fallbackText, lang, allowBargeIn);
        }
      };

      let src = "";
      let isObjectUrl = false;
      let watchdogMs = 1500;

      if (audioBase64) {
        try {
          const binary = atob(audioBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: "audio/mpeg" });
          src = URL.createObjectURL(blob);
          isObjectUrl = true;
          audioUrlRef.current = src;
        } catch {
          if (!externalUrl) {
            if (allowTtsFallback) {
              speakWithBrowserFallback(fallbackText, lang, allowBargeIn);
            }
            return;
          }
        }
      }

      if (!src && externalUrl) {
        src = externalUrl;
        isObjectUrl = false;
        watchdogMs = 3000;
      }

      if (!src) {
        if (allowTtsFallback) {
          speakWithBrowserFallback(fallbackText, lang, allowBargeIn);
        }
        return;
      }

      try {
        const audio = new Audio(src);
        audioElRef.current = audio;

        let started = false;
        watchdogRef.current = window.setTimeout(() => {
          if (!started && audioElRef.current === audio) {
            fallbackOrStop();
          }
        }, watchdogMs);

        audio.onplay = () => {
          if (audioElRef.current !== audio) return;
          started = true;
          if (watchdogRef.current !== null) {
            window.clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          isSpeakingRef.current = true;
          setIsSpeaking(true);
          if (allowBargeIn) {
            void startBargeInMonitor();
          }
        };
        audio.onended = () => {
          if (audioElRef.current !== audio) return;
          stopSpeaking();
          if (allowBargeIn) {
            scheduleAutoRestart();
          }
        };
        audio.onerror = () => {
          if (audioElRef.current !== audio) return;
          fallbackOrStop();
        };

        void audio.play().catch(() => {
          if (audioElRef.current !== audio) return;
          fallbackOrStop();
        });
      } catch {
        if (isObjectUrl && audioUrlRef.current) {
          URL.revokeObjectURL(audioUrlRef.current);
          audioUrlRef.current = null;
        }
        if (allowTtsFallback) {
          speakWithBrowserFallback(fallbackText, lang, allowBargeIn);
        }
      }
    },
    [
      scheduleAutoRestart,
      speakWithBrowserFallback,
      startBargeInMonitor,
      stopSpeaking,
      voiceOutputEnabled,
    ]
  );

  const cleanupCapture = useCallback(() => {
    setIsUserSpeaking(false);
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const clearProcessingTimer = useCallback(() => {
    if (processingTimerRef.current !== null) {
      window.clearTimeout(processingTimerRef.current);
      processingTimerRef.current = null;
    }
  }, []);

  const closeActiveSocket = useCallback(() => {
    clearProcessingTimer();
    const existing = wsRef.current;
    wsRef.current = null;
    awaitingWsResponseRef.current = false;
    if (existing) {
      existing.onmessage = null;
      existing.onerror = null;
      existing.onclose = null;
      existing.close();
    }
  }, [clearProcessingTimer]);

  const cancelProcessing = useCallback(() => {
    listenGenRef.current += 1;
    continuousTurnActiveRef.current = false;
    clearAutoRestartTimer();
    clearProcessingTimer();
    isListeningRef.current = false;
    setIsListening(false);
    setPartialTranscript("");
    stopSpeaking();
    cleanupCapture();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      try {
        existing.send(JSON.stringify({ type: "cancel" }));
      } catch {
        // ignore
      }
    }
    closeActiveSocket();
    setIsProcessing(false);
  }, [cleanupCapture, clearAutoRestartTimer, clearProcessingTimer, closeActiveSocket, stopSpeaking]);

  const startBrowserSpeechFallback = useCallback(() => {
    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (event: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      isListeningRef.current = false;
      setIsListening(false);
      onError(
        "Live AWS voice transcription is offline and browser voice input is unsupported here. Please type or use the 1-click demo buttons below."
      );
      return;
    }

    voiceModeRef.current = "browser-speech";
    setVoiceMode("browser-speech");
    const recognition = new SpeechRecognition();
    recognition.lang = language === "hi-IN" ? "hi-IN" : "en-IN";
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    let finalTranscript = "";
    isListeningRef.current = true;
    setIsListening(true);

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript || "";
        if (res.isFinal) {
          finalTranscript += `${text} `;
        } else {
          interim += text;
        }
      }
      setPartialTranscript((finalTranscript + interim).trim());
    };

    recognition.onerror = () => {
      isListeningRef.current = false;
      setIsListening(false);
      setPartialTranscript("");
      recognitionRef.current = null;
      onError("Could not hear clearly. Please speak again or type below.");
    };

    recognition.onend = () => {
      isListeningRef.current = false;
      setIsListening(false);
      recognitionRef.current = null;
      const cleaned = finalTranscript.trim();
      setPartialTranscript("");
      if (cleaned) {
        onTranscriptFallback(cleaned);
      }
    };

    recognition.start();
  }, [language, onError, onTranscriptFallback]);

  const stopListening = useCallback(async (options?: { endConversation?: boolean }) => {
    listenGenRef.current += 1;
    clearAutoRestartTimer();
    if (options?.endConversation) {
      continuousTurnActiveRef.current = false;
    }
    isListeningRef.current = false;
    setIsListening(false);

    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      return;
    }

    cleanupCapture();

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      awaitingWsResponseRef.current = true;
      setIsProcessing(true);
      clearProcessingTimer();
      processingTimerRef.current = window.setTimeout(() => {
        if (awaitingWsResponseRef.current) {
          closeActiveSocket();
          setIsProcessing(false);
          setPartialTranscript("");
          onError("Response took too long. Please tap to talk again.");
        }
      }, 16000);
      ws.send(JSON.stringify({ type: "stop" }));
      return;
    }

    // WAV HTTP fallback if WS never opened but PCM chunks exist
    if (pcmChunksRef.current.length > 0 && voiceModeRef.current === "wav-http") {
      setIsProcessing(true);
      try {
        const wavBlob = encodePcm16ToWav(pcmChunksRef.current, 16000);
        pcmChunksRef.current = [];
        const res = await sendVoiceWav(wavBlob, { sessionId, language });
        if (res.sttUnavailable) {
          startBrowserSpeechFallback();
          return;
        }
        if (res.reply || res.escalated) {
          if (res.escalated) {
            continuousTurnActiveRef.current = false;
          }
          playReplyAudio(res.audioBase64, res.reply, res.language, {
            audioUrl: res.audioUrl,
            allowBargeIn: !res.escalated,
            allowTtsFallback: true,
          });
          onVoiceTurnResult(res);
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : "Voice upload failed.");
      } finally {
        setIsProcessing(false);
      }
    }
  }, [
    cleanupCapture,
    clearAutoRestartTimer,
    clearProcessingTimer,
    closeActiveSocket,
    language,
    onError,
    onVoiceTurnResult,
    playReplyAudio,
    sessionId,
    startBrowserSpeechFallback,
  ]);

  const startListening = useCallback(async () => {
    clearAutoRestartTimer();
    continuousTurnActiveRef.current = true;
    stopSpeaking();
    closeActiveSocket();
    clearProcessingTimer();
    setIsProcessing(false);
    setPartialTranscript("");
    setIsUserSpeaking(false);
    pcmChunksRef.current = [];

    const myListenGen = listenGenRef.current + 1;
    listenGenRef.current = myListenGen;

    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined" ||
      typeof WebSocket === "undefined"
    ) {
      startBrowserSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (
        listenGenRef.current !== myListenGen ||
        (typeof document !== "undefined" &&
          (document.hidden || !document.hasFocus()))
      ) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const ctx = new AudioContext();
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      audioCtxRef.current = ctx;
      await ctx.audioWorklet.addModule("/pcm-worklet.js");

      if (
        listenGenRef.current !== myListenGen ||
        (typeof document !== "undefined" &&
          (document.hidden || !document.hasFocus()))
      ) {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => {});
        mediaStreamRef.current = null;
        audioCtxRef.current = null;
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(ctx, "pcm-16k-processor");
      workletNodeRef.current = workletNode;

      workletNode.port.postMessage({
        type: "vad_config",
        enabled: enableVad,
        emitPcm: true,
        assistantSpeaking: false,
        silenceMs,
      });

      source.connect(workletNode);
      workletNode.connect(ctx.destination);

      const params = new URLSearchParams();
      if (sessionId) params.set("sessionId", sessionId);
      params.set("language", language);

      const ws = new WebSocket(wsUrl(`/ws/voice?${params.toString()}`));
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;
      voiceModeRef.current = "aws-ws";
      setVoiceMode("aws-ws");
      isListeningRef.current = true;
      setIsListening(true);

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "start", sessionId, language }));
      };

      workletNode.port.onmessage = (
        event: MessageEvent<ArrayBuffer | VadWorkletMessage>
      ) => {
        const data = event.data;

        if (data instanceof ArrayBuffer) {
          pcmChunksRef.current.push(data);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(data);
          }
          return;
        }

        if (!data || typeof data !== "object") return;

        if (data.type === "speech_start") {
          setIsUserSpeaking(true);
        } else if (data.type === "speech_end") {
          setIsUserSpeaking(false);
          if (enableVad && isListeningRef.current) {
            void stopListeningRef.current();
          }
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === "partial") {
            setPartialTranscript(msg.text || "");
          } else if (msg.type === "filler") {
            if (msg.audioBase64 || msg.audioUrl) {
              playReplyAudio(msg.audioBase64, "", msg.language, {
                audioUrl: msg.audioUrl,
                allowBargeIn: false,
                allowTtsFallback: false,
              });
            }
          } else if (msg.type === "interrupt_emergency") {
            clearAutoRestartTimer();
            continuousTurnActiveRef.current = false;
            isListeningRef.current = false;
            setIsListening(false);
            setIsProcessing(false);
            setPartialTranscript("");
            cleanupCapture();
            closeActiveSocket();
            playReplyAudio(msg.audioBase64, msg.reply, msg.language, {
              audioUrl: msg.audioUrl,
              allowBargeIn: false,
              allowTtsFallback: true,
            });
            onVoiceTurnResult({ ...msg, isInterrupt: true });
          } else if (msg.type === "response") {
            isListeningRef.current = false;
            setIsListening(false);
            setIsProcessing(false);
            setPartialTranscript("");
            cleanupCapture();
            closeActiveSocket();
            playReplyAudio(msg.audioBase64, msg.reply, msg.language, {
              audioUrl: msg.audioUrl,
              allowBargeIn: true,
              allowTtsFallback: true,
            });
            onVoiceTurnResult(msg);
          } else if (msg.type === "no_speech") {
            clearAutoRestartTimer();
            continuousTurnActiveRef.current = false;
            clearProcessingTimer();
            isListeningRef.current = false;
            setIsListening(false);
            setIsProcessing(false);
            setPartialTranscript("");
            cleanupCapture();
            closeActiveSocket();
            onError("Didn't catch that. Tap to talk again.");
          } else if (msg.type === "turn_error") {
            clearAutoRestartTimer();
            continuousTurnActiveRef.current = false;
            clearProcessingTimer();
            isListeningRef.current = false;
            setIsListening(false);
            setIsProcessing(false);
            setPartialTranscript("");
            cleanupCapture();
            closeActiveSocket();
            onError(msg.message || "Could not finish your request. Please try again.");
          } else if (msg.type === "cancelled") {
            clearAutoRestartTimer();
            continuousTurnActiveRef.current = false;
            clearProcessingTimer();
            isListeningRef.current = false;
            setIsListening(false);
            setIsProcessing(false);
            setPartialTranscript("");
            cleanupCapture();
            closeActiveSocket();
          } else if (msg.type === "stt_unavailable") {
            clearProcessingTimer();
            isListeningRef.current = false;
            setIsListening(false);
            setIsProcessing(false);
            cleanupCapture();
            closeActiveSocket();
            startBrowserSpeechFallback();
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        voiceModeRef.current = "wav-http";
        setVoiceMode("wav-http");
      };

      ws.onclose = () => {
        clearProcessingTimer();
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (awaitingWsResponseRef.current) {
          awaitingWsResponseRef.current = false;
          setIsProcessing(false);
        }
      };
    } catch {
      cleanupCapture();
      startBrowserSpeechFallback();
    }
  }, [
    cleanupCapture,
    clearAutoRestartTimer,
    clearProcessingTimer,
    closeActiveSocket,
    enableVad,
    language,
    onError,
    onVoiceTurnResult,
    playReplyAudio,
    sessionId,
    silenceMs,
    startBrowserSpeechFallback,
    stopSpeaking,
  ]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  useEffect(() => {
    stopListeningRef.current = stopListening;
  }, [stopListening]);

  // If the caller switches language mid-call while the mic is live, update WS / restart stream cleanly.
  useEffect(() => {
    if (prevLanguageRef.current === language) return;
    prevLanguageRef.current = language;
    if (!isListeningRef.current) return;

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (!partialTranscriptRef.current.trim()) {
        cleanupCapture();
        closeActiveSocket();
        void startListeningRef.current();
      } else {
        ws.send(JSON.stringify({ type: "set_language", language }));
      }
      return;
    }

    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      startBrowserSpeechFallback();
    }
  }, [cleanupCapture, closeActiveSocket, language, startBrowserSpeechFallback]);

  // Immediately stop listening / barge-in mic when user switches tab or app window (e.g. WhatsApp)
  useEffect(() => {
    const pauseMicForBackground = () => {
      clearAutoRestartTimer();
      continuousTurnActiveRef.current = false;
      if (isListeningRef.current) {
        listenGenRef.current += 1;
        isListeningRef.current = false;
        setIsListening(false);
        setPartialTranscript("");
        cleanupCapture();
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
        }
        const existing = wsRef.current;
        if (existing && existing.readyState === WebSocket.OPEN) {
          try {
            existing.send(JSON.stringify({ type: "cancel" }));
          } catch {
            // ignore
          }
        }
        closeActiveSocket();
        setIsProcessing(false);
      }
      stopBargeInMonitor();
    };

    const onVisibilityChange = () => {
      if (document.hidden) pauseMicForBackground();
    };
    const onWindowBlur = () => {
      pauseMicForBackground();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [cleanupCapture, clearAutoRestartTimer, closeActiveSocket, stopBargeInMonitor]);

  useEffect(() => {
    return () => {
      clearAutoRestartTimer();
      continuousTurnActiveRef.current = false;
      clearProcessingTimer();
      stopSpeaking();
      cleanupCapture();
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
      closeActiveSocket();
    };
  }, [cleanupCapture, clearAutoRestartTimer, clearProcessingTimer, closeActiveSocket, stopSpeaking]);

  return {
    isListening,
    isSpeaking,
    isUserSpeaking,
    isProcessing,
    partialTranscript,
    voiceMode,
    startListening,
    stopListening,
    cancelProcessing,
    stopSpeaking,
    playReplyAudio,
  };
}

