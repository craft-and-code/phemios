import { feedback } from "../components/dsp-feedback.test-support";
import { describe, expect, it } from "vitest";
import { parsePlayback, parseOutputs } from "./playback-state";
const state = {
  status: "paused",
  reference: "track:one",
  index: 0,
  total: 2,
  position_ms: 1234,
  duration_ms: null,
  sample_rate: 48000,
  volume: 0.25,
  history_confirmed: true,
  device: "",
  error: "",
};
describe("native player state", () => {
  it("accepts only the optional negotiated album preparation phase without changing playback facts", () => {
    expect(parsePlayback(state).preparation).toBeUndefined();
    expect(parsePlayback({ ...state, preparation: null }).preparation).toBeNull();
    const preparing = parsePlayback({
      ...state,
      status: "connecting",
      preparation: "album_normalization",
    });
    expect(preparing).toMatchObject({
      status: "connecting",
      preparation: "album_normalization",
      position_ms: 1234,
      history_confirmed: true,
    });
    for (const preparation of ["unknown", true, 1, {}])
      expect(() => parsePlayback({ ...state, preparation })).toThrow();
  });
  it("retains unknown duration and actual consumed position", () => {
    expect(parsePlayback(state).duration_ms).toBeNull();
    expect(parsePlayback(state).position_ms).toBe(1234);
    expect(parseOutputs([{ id: "output:one", name: "Speakers", default: true }])[0]?.default).toBe(
      true,
    );
  });
  it("refuses invalid clocks, indices, volume and ambiguous outputs", () => {
    for (const change of [
      { position_ms: -1 },
      { index: 2 },
      { volume: 2 },
      { duration_ms: "0" },
      { status: "unknown" },
      { total: 4097 },
    ])
      expect(() => parsePlayback({ ...state, ...change })).toThrow();
    expect(() =>
      parseOutputs([
        { id: "x", name: "a", default: false },
        { id: "x", name: "b", default: false },
      ]),
    ).toThrow();
  });
});

it("rejects invalid meters and preserves measured levels without inventing activity", () => {
  expect(parsePlayback({ ...state, levels: [0.1, 0.4, 0.2, 0.7] }).levels).toEqual([
    0.1, 0.4, 0.2, 0.7,
  ]);
  expect(() => parsePlayback({ ...state, levels: [0.1, 0.2] })).toThrow();
  expect(() => parsePlayback({ ...state, levels: [0, 0, 0, 1.1] })).toThrow();
  expect(parsePlayback(state).levels).toEqual([0, 0, 0, 0]);
  expect(parsePlayback(state).ppm_levels).toBeUndefined();
  expect(parsePlayback({ ...state, ppm_levels: [0.125, 1.02] }).ppm_levels).toEqual([0.125, 1.02]);
  for (const ppm_levels of [[0.1], [0, 1.1], [-0.1, 0], [0, Infinity], null])
    expect(() => parsePlayback({ ...state, ppm_levels })).toThrow();
});
it("validates seek acknowledgements and the FlacCompagnon output level", () => {
  expect(parsePlayback(state).seek_id).toBe(0);
  expect(parsePlayback({ ...state, seek_id: 7, level: 0.6 }).seek_id).toBe(7);
  for (const seek_id of [-1, 1.5, "7"])
    expect(() => parsePlayback({ ...state, seek_id })).toThrow();
  for (const level of [-0.1, 1.1, "0.6"])
    expect(() => parsePlayback({ ...state, level })).toThrow();
});

it("accepts the native saved-history revision without confirming the current track", () => {
  expect(parsePlayback(state).history_revision).toBeUndefined();
  expect(parsePlayback({ ...state, history_revision: 2, history_confirmed: false })).toMatchObject({
    history_revision: 2,
    history_confirmed: false,
  });
  for (const history_revision of [-1, 1.5, "2", null])
    expect(() => parsePlayback({ ...state, history_revision })).toThrow();
});

it("retains repeat modes and refuses unknown modes without inventing playback", () => {
  expect(parsePlayback({ ...state, repeat: "one" }).repeat).toBe("one");
  expect(parsePlayback(state).repeat).toBe("off");
  expect(() => parsePlayback({ ...state, repeat: "forever" })).toThrow();
});

it("validates measured frequency banks together without inventing legacy data", () => {
  const spectrum = Array(24).fill(0.2),
    spectrum_hz = Array.from({ length: 24 }, (_, i) => 32 * (i + 1));
  expect(parsePlayback({ ...state, spectrum, spectrum_hz }).spectrum).toEqual(spectrum);
  expect(parsePlayback(state).spectrum).toBeUndefined();
  for (const change of [
    { spectrum: Array(23).fill(0) },
    { spectrum: [NaN, ...spectrum.slice(1)] },
    { spectrum_hz: [0, ...spectrum_hz.slice(1)] },
    { spectrum_hz: undefined },
  ])
    expect(() => parsePlayback({ ...state, spectrum, spectrum_hz, ...change })).toThrow();
});
it("accepts sparse stable occurrence ids but rejects removed-slot restoration outside the slot bound", () => {
  expect(parsePlayback({ ...state, total: 4, index: 2, queue: [2, 0] }).queue).toEqual([2, 0]);
  expect(() => parsePlayback({ ...state, total: 4, queue: [2, 2] })).toThrow();
  expect(() => parsePlayback({ ...state, total: 4, queue: [0, 4] })).toThrow();
});

it("bounds protected crossfade occurrences without inventing reservations for legacy snapshots", () => {
  expect(parsePlayback(state).protected_occurrences).toBeUndefined();
  expect(parsePlayback({ ...state, protected_occurrences: [0, 1] }).protected_occurrences).toEqual([
    0, 1,
  ]);
  expect(() => parsePlayback({ ...state, protected_occurrences: [2] })).toThrow();
  expect(() => parsePlayback({ ...state, protected_occurrences: "0" })).toThrow();
});

it("keeps measured headroom distinct from unknown peaks and rejects corrupt effects telemetry", () => {
  const extra = {
    dsp_processing_active: true,
    dsp_guarded_samples: 0,
    preventive_headroom: { gain_db: -2, measured: true },
    convolution: { sample_rate: 48000, channels: 1, frames: 1024 },
  };
  expect(parsePlayback({ ...state, ...extra }).preventive_headroom).toEqual(
    extra.preventive_headroom,
  );
  for (const change of [
    { dsp_guarded_samples: -1 },
    { dsp_guarded_samples: "0" },
    { preventive_headroom: { gain_db: 1, measured: true } },
    { convolution: { ...extra.convolution, channels: "1" } },
    { convolution: { ...extra.convolution, frames: 65537 } },
  ])
    expect(() => parsePlayback({ ...state, ...extra, ...change })).toThrow();
});

it("accepts legacy native states and validates explicit ALAC and PCM ramp policies", () => {
  expect(parsePlayback(state).assume_alac_layout).toBeUndefined();
  expect(parsePlayback(state).ramp_ms).toBeUndefined();
  for (const ramp_ms of [0, 5, 100]) {
    for (const assume_alac_layout of [false, true]) {
      const parsed = parsePlayback({ ...state, ramp_ms, assume_alac_layout });
      expect(parsed.ramp_ms).toBe(ramp_ms);
      expect(parsed.assume_alac_layout).toBe(assume_alac_layout);
    }
  }
  for (const ramp_ms of [null, -1, 101, 1.5, Infinity, "5", {}, []])
    expect(() => parsePlayback({ ...state, ramp_ms })).toThrow();
  for (const assume_alac_layout of [null, 1, "true", {}, []])
    expect(() => parsePlayback({ ...state, assume_alac_layout })).toThrow();
});

it("accepts the shared generated-PCM observer and refuses malformed feedback", () => {
  expect(parsePlayback({ ...state, dsp_feedback: feedback() }).dsp_feedback?.stage).toBe(
    "produced_pcm",
  );
  expect(() =>
    parsePlayback({ ...state, dsp_feedback: { ...feedback(), input_rms_dbfs: [NaN, 0] } }),
  ).toThrow();
});

it("validates optional native sleep telemetry without fabricating support on older hosts", () => {
  expect(parsePlayback(state).sleep_token).toBeUndefined();
  expect(parsePlayback({ ...state, sleep_token: 3, sleep_fading: true })).toMatchObject({
    sleep_token: 3,
    sleep_fading: true,
  });
  for (const change of [{ sleep_token: -1 }, { sleep_token: "3" }, { sleep_fading: "true" }])
    expect(() => parsePlayback({ ...state, ...change })).toThrow();
});

it("retains observed policy and underruns without inventing them for a legacy engine", () => {
  expect(parsePlayback({ ...state, policy: "dsp", underrun_frames: 123 })).toMatchObject({
    policy: "dsp",
    underrun_frames: 123,
  });
  expect(parsePlayback(state).policy).toBeUndefined();
  expect(parsePlayback({ ...state, device: "@hqplayer", policy: "hqplayer" }).policy).toBe(
    "hqplayer",
  );
  for (const patch of [
    { policy: ["dsp"] },
    { policy: "invalid" },
    { underrun_frames: -1 },
    { underrun_frames: "0" },
  ])
    expect(() => parsePlayback({ ...state, ...patch })).toThrow();
});

it("admits one virtual HQPlayer route alongside 64 physical outputs, never 65 physical outputs", () => {
  const outputs = Array.from({ length: 64 }, (_, index) => ({
    id: "fixture:" + index,
    name: "Device " + index,
    default: false,
  }));
  const hq = { id: "@hqplayer", name: "HQPlayer", default: false };
  expect(parseOutputs([...outputs, hq])).toHaveLength(65);
  expect(() => parseOutputs([...outputs, { ...hq, id: "fixture:over-limit" }])).toThrow();
  expect(() => parseOutputs([hq, hq])).toThrow();
});

it("distinguishes observed Mac AirPlay PCM routes from similarly named devices and exclusive modes", () => {
  const other = { id: "coreaudio:wired", name: "AirPlay", default: false };
  const route = { id: "coreaudio:route", name: "Living room", default: true, airplay: true };
  expect(parseOutputs([other, route])).toEqual([other, route]);
  for (const invalid of [
    { ...route, id: "@hqplayer" },
    { ...route, airplay: "true" },
    { ...route, id: "@dop/coreaudio:route", dop: true },
  ])
    expect(() => parseOutputs([invalid])).toThrow();
});
