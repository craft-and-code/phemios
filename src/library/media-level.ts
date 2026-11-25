import { createEffect, createSignal, onCleanup } from "solid-js";
import { sampleRadioWave } from "../radio/waveform";
/** Observe an existing media sample tap only during active visible playback; never create an audio route. */
export function createMediaLevel(
  reference: () => string | undefined,
  sample: (target: Float32Array<ArrayBuffer>) => boolean,
) {
  const [level, setLevel] = createSignal(0, { equals: false });
  createEffect(() => {
    const station = reference();
    setLevel(0);
    if (!station) return;
    const samples = new Float32Array(1024);
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) {
        setLevel(0);
        return;
      }
      sampleRadioWave(samples, sample);
      let energy = 0;
      for (const value of samples) energy += Number.isFinite(value) ? value * value : 0;
      setLevel(Math.min(1, Math.sqrt(energy / samples.length)));
    }, 100);
    onCleanup(() => clearInterval(timer));
  });
  return level;
}
