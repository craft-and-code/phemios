/** Synthetic transport replies only; DSP correctness is tested against the Rust engine. */
export const controls = () => ({
  enabled: false,
  mode: "parametric",
  band_count: 1,
  bands: [{ enabled: true, kind: "bell", frequency_hz: 640, gain_db: 0, q: 2 }],
  graphic: { octave: Array(10).fill(0), two_thirds: Array(15).fill(0), third: Array(31).fill(0) },
  channels_linked: true,
  right: null,
});
export const document = (owner = "A") =>
  JSON.stringify({
    version: 1,
    processing: "shared",
    equalizer: controls(),
    impulse: { sample_rate: 48000, channels: [[0.5, 0.25]] },
    owner,
  });
export const view = (text: string, rate: number) => {
  const equalizer = JSON.parse(text).equalizer;
  const channel = {
    graphic_key: null,
    bands: equalizer.bands,
    sum_db: Array(16).fill(0),
    bands_db: equalizer.bands.map(() => Array(16).fill(0)),
  };
  return JSON.stringify({
    version: 1,
    equalizer,
    modes: ["parametric", "graphic_31"],
    kinds: ["bell"],
    gain_kinds: ["bell"],
    default_band: equalizer.bands[0],
    limits: { frequency_hz: [10, 96000], gain_db: [-24, 24], q: [0.1, 20], band_count: [1, 32] },
    response: {
      sample_rate: rate,
      frequencies_hz: Array.from({ length: 16 }, (_, i) => 10 + i),
      channels: [channel, channel],
    },
  });
};
export const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
