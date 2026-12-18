class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.buffer = [];
    this.chunkSamples = 1600; // 100ms at 16 kHz

    // Configurable VAD settings (override anytime via port.postMessage)
    this.vadEnabled = true;
    this.emitPcm = true;             // False during monitor-only barge-in listening
    this.assistantSpeaking = false;
    this.startThreshold = 0.022;     // Min RMS to start speech (normal listening)
    this.stopThreshold = 0.012;      // RMS below this counts as silence (hysteresis)
    this.bargeInThreshold = 0.045;   // Higher RMS required while Aanya is speaking
    this.minSpeechMs = 120;          // Ignore short clicks/pops (< 120 ms)
    this.bargeInMinSpeechMs = 260;   // Sustained speech required to interrupt Aanya
    this.bargeInGraceMs = 350;       // Ignore brief AEC bleed at playback start
    this.silenceMs = 1000;           // Auto-stop after ~1s of silence
    this.levelIntervalMs = 100;      // Throttle UI meter events (~10 Hz)

    // Runtime state
    this.isSpeaking = false;
    this.pendingSpeechMs = 0;
    this.silenceAccumMs = 0;
    this.speechAccumMs = 0;
    this.graceRemainingMs = 0;
    this.levelAccumMs = 0;
    this.noiseFloor = 0.005;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "vad_config") {
        if (typeof msg.enabled === "boolean") this.vadEnabled = msg.enabled;
        if (typeof msg.emitPcm === "boolean") {
          this.emitPcm = msg.emitPcm;
          if (!this.emitPcm) this.buffer = [];
        }
        if (typeof msg.assistantSpeaking === "boolean") {
          this.assistantSpeaking = msg.assistantSpeaking;
          this.pendingSpeechMs = 0;
          this.graceRemainingMs = msg.assistantSpeaking ? this.bargeInGraceMs : 0;
        }
        if (typeof msg.startThreshold === "number" && msg.startThreshold >= 0) {
          this.startThreshold = msg.startThreshold;
        }
        if (typeof msg.stopThreshold === "number" && msg.stopThreshold >= 0) {
          this.stopThreshold = msg.stopThreshold;
        }
        if (typeof msg.bargeInThreshold === "number" && msg.bargeInThreshold >= 0) {
          this.bargeInThreshold = msg.bargeInThreshold;
        }
        if (typeof msg.minSpeechMs === "number" && msg.minSpeechMs >= 0) {
          this.minSpeechMs = msg.minSpeechMs;
        }
        if (typeof msg.bargeInMinSpeechMs === "number" && msg.bargeInMinSpeechMs >= 0) {
          this.bargeInMinSpeechMs = msg.bargeInMinSpeechMs;
        }
        if (typeof msg.bargeInGraceMs === "number" && msg.bargeInGraceMs >= 0) {
          this.bargeInGraceMs = msg.bargeInGraceMs;
        }
        if (typeof msg.silenceMs === "number" && msg.silenceMs > 0) {
          this.silenceMs = msg.silenceMs;
        }
      } else if (msg.type === "vad_reset") {
        this.resetVadState();
      }
    };
  }

  resetVadState() {
    this.isSpeaking = false;
    this.pendingSpeechMs = 0;
    this.silenceAccumMs = 0;
    this.speechAccumMs = 0;
    this.levelAccumMs = 0;
    this.buffer = [];
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;

    const channel = input[0];

    // 1. Existing 16kHz 16-bit PCM chunking (skipped in monitor-only barge-in mode)
    if (this.emitPcm) {
      const ratio = sampleRate / this.targetRate;
      for (let i = 0; i < channel.length; i += ratio) {
        const idx = Math.floor(i);
        const clamped = Math.max(-1, Math.min(1, channel[idx]));
        const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
        this.buffer.push(int16);

        if (this.buffer.length >= this.chunkSamples) {
          const out = new Int16Array(this.buffer);
          this.buffer = [];
          this.port.postMessage(out.buffer, [out.buffer]);
        }
      }
    }

    // 2. RMS Voice Activity Detection
    if (!this.vadEnabled) return true;

    let sumSq = 0;
    for (let i = 0; i < channel.length; i++) {
      const s = channel[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / channel.length);
    const frameMs = (channel.length / sampleRate) * 1000;

    if (this.graceRemainingMs > 0) {
      this.graceRemainingMs = Math.max(0, this.graceRemainingMs - frameMs);
      return true;
    }

    // Adapt ambient noise floor only when idle and Aanya is silent
    if (!this.isSpeaking && this.pendingSpeechMs === 0 && !this.assistantSpeaking) {
      const alpha = rms < this.noiseFloor ? 0.08 : 0.015;
      this.noiseFloor = Math.min(
        0.015,
        Math.max(0.002, this.noiseFloor * (1 - alpha) + rms * alpha)
      );
    }

    const activeStartThreshold = this.assistantSpeaking
      ? Math.max(this.bargeInThreshold, this.noiseFloor * 4.0)
      : Math.max(this.startThreshold, this.noiseFloor * 2.8);
    const activeStopThreshold = Math.max(this.stopThreshold, this.noiseFloor * 1.6);
    const requiredOnsetMs = this.assistantSpeaking
      ? this.bargeInMinSpeechMs
      : this.minSpeechMs;

    if (!this.isSpeaking) {
      if (rms >= activeStartThreshold) {
        this.pendingSpeechMs += frameMs;
        if (this.pendingSpeechMs >= requiredOnsetMs) {
          const reason = this.assistantSpeaking ? "barge_in" : "speech";
          this.isSpeaking = true;
          this.speechAccumMs = this.pendingSpeechMs;
          this.pendingSpeechMs = 0;
          this.silenceAccumMs = 0;
          if (reason === "barge_in") {
            this.assistantSpeaking = false;
          }
          this.port.postMessage({
            type: "speech_start",
            reason,
            rms,
            noiseFloor: this.noiseFloor,
          });
        }
      } else {
        this.pendingSpeechMs = Math.max(0, this.pendingSpeechMs - frameMs * 2);
      }
    } else {
      this.speechAccumMs += frameMs;
      if (rms < activeStopThreshold) {
        this.silenceAccumMs += frameMs;
        if (this.silenceAccumMs >= this.silenceMs) {
          const durationMs = Math.round(this.speechAccumMs);
          this.isSpeaking = false;
          this.pendingSpeechMs = 0;
          this.silenceAccumMs = 0;
          this.speechAccumMs = 0;
          this.port.postMessage({
            type: "speech_end",
            durationMs,
            silenceMs: this.silenceMs,
            rms,
          });
        }
      } else {
        this.silenceAccumMs = 0;
      }
    }

    this.levelAccumMs += frameMs;
    if (this.levelAccumMs >= this.levelIntervalMs) {
      this.levelAccumMs = 0;
      this.port.postMessage({
        type: "vad_level",
        rms,
        noiseFloor: this.noiseFloor,
        speaking: this.isSpeaking,
      });
    }

    return true;
  }
}

registerProcessor("pcm-16k-processor", Pcm16kProcessor);