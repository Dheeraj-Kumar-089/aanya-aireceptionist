class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.buffer = [];
    this.chunkSamples = 1600; // 100ms at 16 kHz
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];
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

    return true;
  }
}

registerProcessor("pcm-16k-processor", Pcm16kProcessor);
