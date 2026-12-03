import { describe, expect, it } from "vitest";
import {
  chainLabel,
  measurement,
  observeAudio,
  parseAudioChain,
  parseChainBenchmark,
} from "./audio-chain";
import { chainFixture } from "./audio-chain-test-fixtures";
describe("observed audio chain", () => {
  it("ignores saved modes and retains the admitted source and output precision", () => {
    const c = chainFixture();
    c.effects = [];
    c.policy = "without-effects";
    c.state = "paused";
    const o = observeAudio(
      { audio_chain: c, status: "paused", policy: "dop", dsp_processing_active: true },
      "local",
    );
    expect(chainLabel(o)).toBe("DSP 64 bits · neutre");
    expect(o.state).toBe("paused");
    expect(o.chain?.input).toEqual({ rate: 96000, channels: 6, bits: 24 });
    expect(o.chain?.output.bits).toBe(32);
  });
  it.each(["radio", "podcast", "dvd", "mtv", "video", "streaming"])(
    "does not borrow a paused album during %s",
    () => {
      const o = observeAudio({ audio_chain: chainFixture(), status: "paused" }, "media");
      expect(o.chain).toBeNull();
      expect(o.state).toBe("unknown");
    },
  );
  it("uses actual media evidence despite the paused catalogue state", () => {
    const c = chainFixture();
    c.route = "media";
    c.input!.bits = null;
    const o = observeAudio({ audio_chain: c, status: "paused", policy: "bit-perfect" }, "media");
    expect(o.state).toBe("playing");
    expect(o.chain?.input?.bits).toBeNull();
  });
  it("never invents a network DSP route from local settings", () => {
    expect(
      observeAudio({ audio_chain: chainFixture(), status: "playing" }, "network").chain,
    ).toBeNull();
    expect(
      observeAudio({ device: "@hqplayer", audio_chain: chainFixture(), status: "playing" }, "local")
        .state,
    ).toBe("external");
  });
  it.each(["integer", "dop"] as const)(
    "labels %s as an actual bypass without a 64-bit claim",
    (route) => {
      const c = chainFixture();
      c.route = route;
      c.policy = route === "dop" ? "dop" : "bit-perfect";
      c.effects = [];
      c.precision = null;
      c.diagnostics = null;
      expect(chainLabel(observeAudio({ audio_chain: c, status: "playing" }, "local"))).toContain(
        "contourné",
      );
      expect(() => parseAudioChain({ ...c, precision: 64 })).toThrow();
    },
  );
  it("retains unknown and idle states for old engines and closed sessions", () => {
    expect(
      observeAudio({ status: "playing", policy: "dsp", dsp_processing_active: true }, "local")
        .state,
    ).toBe("unknown");
    expect(observeAudio({ status: "idle" }, "local").state).toBe("idle");
    expect(() => parseAudioChain({ ...chainFixture(), effects: ["future"] })).toThrow();
    expect(() => parseAudioChain({ ...chainFixture(), health: { sample_rate: 0 } })).toThrow();
  });
  it("aggregates real buffer/counter deltas only within one open stream", () => {
    const first = chainFixture(),
      c = chainFixture();
    first.health!.underrun_frames = 2;
    c.health!.underrun_frames = 12;
    c.health!.queued_frames = 1920;
    const m = measurement(null, first, c, 1000);
    expect(m.missingFrames).toBe(10);
    expect(m.minBufferMs).toBe(20);
    c.health!.queued_frames = 4800;
    expect(measurement(m, first, c, 2000).maxBufferMs).toBe(50);
    expect(() => measurement(m, first, { ...c, id: "next" }, 3000)).toThrow();
    c.health!.underrun_frames = 0;
    expect(() => measurement(m, first, c, 3000)).toThrow();
  });
  it("uses the renderer-owned state when the catalogue snapshot changed between native reads", () => {
    const c = chainFixture();
    c.state = "paused";
    expect(observeAudio({ audio_chain: c, status: "playing" }, "local").state).toBe("paused");
    c.state = "playing";
    expect(observeAudio({ audio_chain: c, status: "paused" }, "local").state).toBe("playing");
    expect(() => parseAudioChain({ ...c, live: false })).toThrow();
  });
  it("labels a retired paused stream explicitly without exposing live buffer counters", () => {
    const c = chainFixture();
    c.live = false;
    c.state = "paused";
    c.health = null;
    c.consumedFrames = null;
    const o = observeAudio({ audio_chain: c, status: "paused" }, "local");
    expect(chainLabel(o)).toBe("Dernier flux observé · sortie fermée");
    expect(o.state).toBe("paused");
    expect(o.chain?.health).toBeNull();
  });
  it("does not turn missing counters into measured zeroes", () => {
    const c = chainFixture();
    c.health = null;
    c.diagnostics = null;
    const m = measurement(null, c, c, 1000);
    expect(m.missingFrames).toBeNull();
    expect(m.peakDbfs).toBeNull();
  });
  it("rejects malformed or non-finite profiling results", () => {
    expect(() =>
      parseChainBenchmark({
        version: 1,
        scope: "synthetic_observed_profile",
        signal: "997hz_0.01_peak",
        chainId: "a",
        stages: [{ stage: "chain", processingMs: Infinity }],
      }),
    ).toThrow();
  });
});

it("rejects mixed clock telemetry and live counters retained on a closed stream", () => {
  const c = chainFixture();
  c.health!.sample_rate = 48000;
  expect(() => parseAudioChain(c)).toThrow();
  const closed = chainFixture();
  closed.live = false;
  closed.state = "paused";
  expect(() => parseAudioChain(closed)).toThrow();
});

import { softwareChainFixture, benchmarkFixture } from "./dsp-diagnostic-test-fixtures";
it("admits the complete software chain only with bounded native format and timing evidence", () => {
  const value = { ...benchmarkFixture("fixture"), softwareChain: softwareChainFixture };
  expect(parseChainBenchmark(value).softwareChain?.output.channels).toBe(6);
  expect(() =>
    parseChainBenchmark({ ...value, softwareChain: { ...softwareChainFixture, audioMs: 0 } }),
  ).toThrow();
  expect(() =>
    parseChainBenchmark({ ...value, softwareChain: { ...softwareChainFixture, decodeMs: NaN } }),
  ).toThrow();
  expect(() =>
    parseChainBenchmark({
      ...value,
      softwareChain: {
        ...softwareChainFixture,
        output: { ...softwareChainFixture.output, sampleFormat: "unknown" },
      },
    }),
  ).toThrow();
});

it("requires network preparation and owned delivery evidence rather than local intent", () => {
  const c = {
    ...chainFixture(),
    route: "network",
    destination: "network",
    scope: "prepared_pcm",
    occurrence: 2,
    bytesSent: 500,
    renderedFrames: 1000,
    health: null,
    consumedFrames: null,
  };
  expect(observeAudio({ audio_chain: c }, "network").chain?.output.channels).toBe(6);
  expect(observeAudio({ audio_chain: c }, "local").chain).toBeNull();
  const prepared = parseAudioChain(c)!;
  expect(() => measurement(null, prepared, prepared, 1000)).toThrow();
  expect(() => parseAudioChain({ ...c, bytesSent: 0 })).toThrow();
  expect(() => parseAudioChain({ ...c, health: chainFixture().health })).toThrow();
  expect(() => parseAudioChain({ ...c, scope: "original_file" })).toThrow();
  const original = {
    ...c,
    scope: "original_file",
    policy: "original",
    precision: null,
    diagnostics: null,
    effects: [],
    input: null,
  };
  expect(chainLabel(observeAudio({ audio_chain: original }, "network"))).toBe(
    "Fichier d’origine · DSP contourné",
  );
});
