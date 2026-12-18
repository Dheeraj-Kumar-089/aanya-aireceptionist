// Captures browser mic audio and converts it to 16kHz 16-bit PCM chunks
// Compatible with Amazon Transcribe streaming (adapted from bolna reference)
class PcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const floatSamples = input[0];
    const ratio = sampleRate / this.targetSampleRate;
    const outputLength = Math.floor(floatSamples.length / ratio);
    const pcm16 = new Int16Array(outputLength);

    for (let i = 0; i < outputLength; i++) {
      const sample = floatSamples[Math.floor(i * ratio)];
      const clamped = Math.max(-1, Math.min(1, sample));
      pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }

    this.port.postMessage(pcm16.buffer, [pcm16.buffer]);
    return true;
  }
}

registerProcessor("pcm-processor", PcmProcessor);