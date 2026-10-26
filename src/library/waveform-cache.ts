import type { Waveform } from "./waveform";
/** One owner/catalogue lifetime. Cache only validated envelopes, never decoded audio.
 * Failed reads remain retryable; retirement discards in-flight results as well as resident entries.
 */
export class WaveformCache {
  private readonly rows = new Map<string, Promise<Waveform>>();
  private retired = false;
  private prefetching = false;
  constructor(
    private readonly read: (reference: string) => Promise<Waveform>,
    private readonly limit = 24,
  ) {}
  get(reference: string): Promise<Waveform> {
    if (this.retired) return Promise.reject(new Error("Waveform cache retired"));
    const held = this.rows.get(reference);
    if (held) {
      this.rows.delete(reference);
      this.rows.set(reference, held);
      return held;
    }
    const pending = this.read(reference)
      .then((value) => {
        if (this.retired) throw new Error("Waveform cache retired");
        return value;
      })
      .catch((failure) => {
        if (this.rows.get(reference) === pending) this.rows.delete(reference);
        throw failure;
      });
    this.rows.set(reference, pending);
    while (this.rows.size > this.limit) this.rows.delete(this.rows.keys().next().value!);
    return pending;
  }
  /** Only one speculative decode at a time; active playback reads can still take priority. */
  prefetch(reference: string) {
    if (this.retired || this.prefetching) return;
    this.prefetching = true;
    void this.get(reference)
      .catch(() => {})
      .finally(() => {
        this.prefetching = false;
      });
  }
  retire() {
    this.retired = true;
    this.rows.clear();
  }
}
