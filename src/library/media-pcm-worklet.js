/* Decoder handoff only. All gain/filtering and final output belong to the native f64 DSP. */
class PhemiosPcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pool = Array.from({ length: 4 }, () => new Float32Array(2048));
    this.block = this.pool.pop();
    this.at = 0;
    this.sequence = 0;
    this.token = "";
    this.failed = false;
    this.port.onmessage = ({ data }) => {
      if (data?.kind === "token" && typeof data.token === "string") {
        this.token = data.token;
        this.at = 0;
        this.failed = false;
      }
      if (
        data?.kind === "buffer" &&
        data.buffer instanceof ArrayBuffer &&
        data.buffer.byteLength === 8192
      )
        this.pool.push(new Float32Array(data.buffer));
    };
  }
  process(inputs, outputs) {
    for (const bus of outputs) for (const channel of bus) channel.fill(0);
    const source = inputs[0];
    if (this.failed) return true;
    if (!this.block) this.block = this.pool.pop();
    if (!this.block) {
      this.failed = true;
      this.port.postMessage({ kind: "error" });
      return true;
    }
    const length = outputs[0]?.[0]?.length ?? 128;
    for (let frame = 0; frame < length; frame++) {
      this.block[this.at++] = source?.[0]?.[frame] ?? 0;
      this.block[this.at++] = source?.[1]?.[frame] ?? source?.[0]?.[frame] ?? 0;
      if (this.at === this.block.length) {
        const samples = this.block;
        this.port.postMessage(
          { kind: "pcm", token: this.token, sequence: ++this.sequence, samples },
          [samples.buffer],
        );
        this.block = this.pool.pop();
        this.at = 0;
        if (!this.block && frame + 1 < length) {
          this.failed = true;
          this.port.postMessage({ kind: "error" });
          break;
        }
      }
    }
    return true;
  }
}
registerProcessor("phemios-pcm", PhemiosPcm);
