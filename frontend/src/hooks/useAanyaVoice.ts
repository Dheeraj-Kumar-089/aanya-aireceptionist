import { useCallback, useEffect, useRef, useState } from "react";
import { sendVoiceWav, wsUrl } from "@/services/triageService";
import type { ChatApiResponse, VoiceLanguage } from "@/types";

export type VoicePipelineMode = "aws-ws" | "wav-http" | "browser-speech";

interface UseAanyaVoiceOptions {
  sessionId: string | null;
  language: VoiceLanguage;
  voiceOutputEnabled: boolean;
  onVoiceTurnResult: (
    data: ChatApiResponse & { transcript?: string; isInterrupt?: boolean }
  ) => void;
  onTranscriptFallback: (transcript: string) => void;
  onError: (message: string) => void;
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
}: UseAanyaVoiceOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [partialTranscript, setPartialTranscript] = useState("");
  const [voiceMode, setVoiceMode] = useState<VoicePipelineMode>("aws-ws");

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const watchdogRef = useRef<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const pcmChunksRef = useRef<ArrayBuffer[]>([]);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const stopSpeaking = useCallback(() => {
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
    setIsSpeaking(false);
  }, []);

  const speakWithBrowserFallback = useCallback(
    (text: string, lang?: string) => {
      if (
        !voiceOutputEnabled ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        !text.trim()
      ) {
        setIsSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang =
        lang === "hi-IN" || (language === "hi-IN" && !lang) ? "hi-IN" : "en-IN";
      utterance.rate = 0.96;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [language, voiceOutputEnabled]
  );

  const playReplyAudio = useCallback(
    (audioBase64: string | null | undefined, fallbackText: string, lang?: string) => {
      if (!voiceOutputEnabled) return;
      stopSpeaking();

      if (!audioBase64) {
        speakWithBrowserFallback(fallbackText, lang);
        return;
      }

      try {
        const binary = atob(audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: "audio/mpeg" });
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audioElRef.current = audio;

        let started = false;
        watchdogRef.current = window.setTimeout(() => {
          if (!started) {
            stopSpeaking();
            speakWithBrowserFallback(fallbackText, lang);
          }
        }, 1500);

        audio.onplay = () => {
          started = true;
          if (watchdogRef.current !== null) {
            window.clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          setIsSpeaking(true);
        };
        audio.onended = () => {
          stopSpeaking();
        };
        audio.onerror = () => {
          stopSpeaking();
          speakWithBrowserFallback(fallbackText, lang);
        };

        void audio.play().catch(() => {
          stopSpeaking();
          speakWithBrowserFallback(fallbackText, lang);
        });
      } catch {
        speakWithBrowserFallback(fallbackText, lang);
      }
    },
    [speakWithBrowserFallback, stopSpeaking, voiceOutputEnabled]
  );

  const cleanupCapture = useCallback(() => {
    if (workletNodeRef.current) {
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
      setIsListening(false);
      onError(
        "Live AWS voice transcription is offline and browser voice input is unsupported here. Please type or use the 1-click demo buttons below."
      );
      return;
    }

    setVoiceMode("browser-speech");
    const recognition = new SpeechRecognition();
    recognition.lang = language === "hi-IN" ? "hi-IN" : "en-IN";
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    let finalTranscript = "";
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
      setIsListening(false);
      setPartialTranscript("");
      recognitionRef.current = null;
      onError("Could not hear clearly. Please speak again or type below.");
    };

    recognition.onend = () => {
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

  const stopListening = useCallback(async () => {
    setIsListening(false);

    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      return;
    }

    cleanupCapture();

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "stop" }));
      return;
    }

    // WAV HTTP fallback if WS never opened but PCM chunks exist
    if (pcmChunksRef.current.length > 0 && voiceMode === "wav-http") {
      try {
        const wavBlob = encodePcm16ToWav(pcmChunksRef.current, 16000);
        pcmChunksRef.current = [];
        const res = await sendVoiceWav(wavBlob, { sessionId, language });
        if (res.sttUnavailable) {
          startBrowserSpeechFallback();
          return;
        }
        if (res.reply) {
          playReplyAudio(res.audioBase64, res.reply, res.language);
          onVoiceTurnResult(res);
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : "Voice upload failed.");
      }
    }
  }, [
    cleanupCapture,
    language,
    onError,
    onVoiceTurnResult,
    playReplyAudio,
    sessionId,
    startBrowserSpeechFallback,
    voiceMode,
  ]);

  const startListening = useCallback(async () => {
    stopSpeaking();
    setPartialTranscript("");
    pcmChunksRef.current = [];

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
      mediaStreamRef.current = stream;

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      await ctx.audioWorklet.addModule("/pcm-worklet.js");

      const source = ctx.createMediaStreamSource(stream);
      const workletNode = new AudioWorkletNode(ctx, "pcm-16k-processor");
      workletNodeRef.current = workletNode;

      source.connect(workletNode);
      workletNode.connect(ctx.destination);

      const params = new URLSearchParams();
      if (sessionId) params.set("sessionId", sessionId);
      params.set("language", language);

      const ws = new WebSocket(wsUrl(`/ws/voice?${params.toString()}`));
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;
      setVoiceMode("aws-ws");
      setIsListening(true);

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "start", sessionId, language }));
      };

      workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        pcmChunksRef.current.push(event.data);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(event.data);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === "partial") {
            setPartialTranscript(msg.text || "");
          } else if (msg.type === "filler") {
            if (msg.audioBase64) {
              playReplyAudio(msg.audioBase64, "", msg.language);
            }
          } else if (msg.type === "interrupt_emergency") {
            setIsListening(false);
            setPartialTranscript("");
            cleanupCapture();
            ws.close();
            playReplyAudio(msg.audioBase64, msg.reply, msg.language);
            onVoiceTurnResult({ ...msg, isInterrupt: true });
          } else if (msg.type === "response") {
            setIsListening(false);
            setPartialTranscript("");
            cleanupCapture();
            ws.close();
            playReplyAudio(msg.audioBase64, msg.reply, msg.language);
            onVoiceTurnResult(msg);
          } else if (msg.type === "stt_unavailable") {
            cleanupCapture();
            ws.close();
            startBrowserSpeechFallback();
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        setVoiceMode("wav-http");
      };
    } catch {
      cleanupCapture();
      startBrowserSpeechFallback();
    }
  }, [
    cleanupCapture,
    language,
    onVoiceTurnResult,
    playReplyAudio,
    sessionId,
    startBrowserSpeechFallback,
    stopSpeaking,
  ]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      cleanupCapture();
      wsRef.current?.close();
    };
  }, [cleanupCapture, stopSpeaking]);

  return {
    isListening,
    isSpeaking,
    partialTranscript,
    voiceMode,
    startListening,
    stopListening,
    stopSpeaking,
    playReplyAudio,
  };
}
