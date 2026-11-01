import { expect, it } from "vitest";
import { parseEffectsView } from "../../packages/ui/effects-view";
const view = () => ({
  version: 1,
  sample_rate: 48000,
  crossfeed: 0.5,
  crossfeed_config: {
    cutoff_hz: 700,
    feed_db: 4.5,
    direct_db: null,
    delay_us: 375.5,
    slope_db_oct: 24,
  },
  crossfeed_preset_id: null,
  direct_attenuation_db: 2.25,
  high_cutoff_hz: 1000,
  crossfeed_presets: [],
  limits: {
    cutoff_hz: [300, 2000],
    feed_db: [3, 15],
    direct_db: [0.5, 3],
    strength: [0, 1],
    delay_us: [0, 2000],
  },
  slopes_db_oct: [6, 12, 24],
  equalizer_compensation: true,
  equalizer_compensation_db: -3.2,
  true_peak: true,
  ceiling_db: -1,
  ceiling_db_limits: [-24, -0.1],
  limiter_latency_frames: 240,
  limiter_latency_ms: 5,
  reserve_db: 0.5,
  filter_bound_db: 6,
  target_lufs: -18,
  impulse: null,
});
it("retains the core's fractional delay, slope choices and prepared level without recalculating DSP", () => {
  const source = view();
  expect(parseEffectsView(source)).toBe(source);
  expect(parseEffectsView(source).equalizer_compensation_db).toBe(-3.2);
});
it("rejects incomplete and malformed modern controls before editing a shared profile", () => {
  for (const change of [
    { crossfeed_config: { ...view().crossfeed_config, slope_db_oct: 18 } },
    { equalizer_compensation_db: NaN },
    { slopes_db_oct: [6, 12.5] },
    { equalizer_compensation: "true" },
    { limits: { ...view().limits, delay_us: null } },
  ]) {
    expect(() => parseEffectsView({ ...view(), ...change })).toThrow();
  }
});
