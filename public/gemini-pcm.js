class GeminiMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(1200);
    this.used = 0;
    this.port.onmessage = ({ data }) => {
      if (data === "finish") {
        if (this.used) this.port.postMessage(this.samples.slice(0, this.used).buffer);
        this.port.postMessage("finished");
      }
    };
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (input) {
      for (const sample of input) {
        const value = Math.max(-1, Math.min(1, sample));
        this.samples[this.used++] = Math.round(value * (value < 0 ? 32768 : 32767));
        if (this.used === this.samples.length) {
          this.port.postMessage(this.samples.buffer, [this.samples.buffer]);
          this.samples = new Int16Array(1200);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("gemini-microphone", GeminiMicrophone);
