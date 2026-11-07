import { expect, it } from "vitest";
import { playbackDiagnostic } from "./playback-diagnostic";
import { lastPlaybackDiagnosticFailure } from "./playback-diagnostic-failure";
import { diagnosticInput, diagnosticEvidence } from "./playback-diagnostic-test-fixtures";
const section = (id: string, input = diagnosticInput()) =>
  playbackDiagnostic(input).find((row) => row.id === id)!;
it("does not turn a cached login or an idle route into a successful measurement", () => {
  const input = diagnosticInput();
  expect(section("connection", input).tone).toBe("unavailable");
  expect(section("output", input).tone).toBe("unavailable");
  expect(section("processing", input).tone).toBe("unavailable");
  input.session = false;
  input.localRunning = false;
  expect(section("connection", input).summary).toContain("arrêté");
});
it("keeps API incompatibility and unloaded catalogues distinct from confirmed session admission", () => {
  const input = diagnosticInput();
  input.connection = { api: 1, catalogLoaded: true, versions: undefined, checkedAt: 1700000000000 };
  expect(section("connection", input).tone).toBe("ok");
  input.connection.api = 2;
  expect(section("connection", input).summary).toContain("incompatible");
  input.connection.api = 1;
  input.connection.catalogLoaded = false;
  expect(section("connection", input).tone).toBe("warning");
  input.connectionError = "Impossible de joindre Aède.";
  expect(section("connection", input).advice).toContain("démarré");
});
it("separates chosen settings from the observed stream and does not call an empty ring an interruption", () => {
  const input = diagnosticInput();
  input.selectedPolicy = "dsp";
  input.state = {
    ...input.state,
    status: "playing",
    policy: "without-effects",
    transport: "pcm",
    sample_rate: 48000,
    dsp_processing_active: false,
    playback_evidence: diagnosticEvidence(),
  };
  expect(section("processing", input).fields).toEqual(
    expect.arrayContaining([
      { label: "Mode choisi", value: "DSP" },
      { label: "Mode ouvert", value: "Sans DSP" },
    ]),
  );
  expect(section("output", input).tone).toBe("ok");
  expect(section("processing", input).tone).toBe("warning");
  expect(section("processing", input).summary).toContain("diffère");
  input.state.underrun_frames = 123;
  expect(section("output", input).tone).toBe("warning");
  expect(section("output", input).advice).toContain("cumulés");
  input.state.status = "ended";
  expect(section("output", input).tone).toBe("unavailable");
});
it("reports failed transport comparison separately from the output and never borrows PCM observations for a radio", () => {
  const input = diagnosticInput(),
    evidence = diagnosticEvidence();
  evidence.transport = {
    algorithm: "sha256",
    scope: "received_f32le_before_client_dsp",
    status: "failed",
    epoch: 1,
    frames: 1,
    actual: "0".repeat(64),
    expected: "1".repeat(64),
  };
  input.state = { ...input.state, status: "playing", playback_evidence: evidence };
  expect(section("processing", input).tone).toBe("warning");
  input.external = { name: "Radio", status: "playing", error: "" };
  expect(section("source", input).tone).toBe("ok");
  expect(section("output", input).tone).toBe("unavailable");
  expect(section("processing", input).tone).toBe("unavailable");
  expect(section("output", input).fields).toEqual([]);
});
it("distinguishes muted output from missing measurements and errors without a message", () => {
  const input = diagnosticInput();
  input.state = {
    ...input.state,
    status: "playing",
    volume: 0,
    playback_evidence: diagnosticEvidence(),
  };
  expect(section("output", input).summary).toContain("zéro");
  input.state.status = "error";
  expect(section("source", input).tone).toBe("warning");
});
it("keeps the last sanitized refusal as history and never echoes unknown event fields", () => {
  expect(lastPlaybackDiagnosticFailure([])).toBeUndefined();
  const refusal = lastPlaybackDiagnosticFailure([
    { at: 1, event: { category: "http", status: 503, code: "request_limit" } },
    { at: 2, event: { category: "http", status: 200 } },
  ]);
  expect(refusal?.code).toBe("request_limit");
  expect(refusal?.advice).toContain("capacité");
  const authentication = lastPlaybackDiagnosticFailure([
    { at: 3, event: { category: "http", status: 503, code: "authentication_busy" } },
  ]);
  expect(authentication?.code).toBe("authentication_busy");
  expect(authentication?.advice).toContain("capacité");
  const unknown = lastPlaybackDiagnosticFailure([
    { at: 3, event: { category: "request", code: "private secret", body: "private path" } },
  ]);
  expect(JSON.stringify(unknown)).not.toContain("private");
  expect(unknown?.code).toBe("other");
});

it("does not assign the stored PCM volume to an original integer stream", () => {
  const input = diagnosticInput();
  input.state = {
    ...input.state,
    status: "playing",
    policy: "bit-perfect",
    transport: "integer",
    volume: 0,
    playback_evidence: diagnosticEvidence(),
  };
  expect(section("output", input).tone).toBe("ok");
  expect(section("output", input).fields.some((field) => field.label === "Volume local")).toBe(
    false,
  );
});

it("keeps a classified refusal when the same failure also produces an unclassified IPC error", () => {
  const refused = { at: 1, event: { category: "http", status: 503, code: "playback_busy" } };
  const bridge = { at: 2, event: { category: "ipc", command: "playback_start", outcome: "error" } };
  const generic = { at: 2, event: { category: "request", code: "request_failed" } };
  expect(lastPlaybackDiagnosticFailure([refused, generic, bridge])?.code).toBe("playback_busy");
  expect(lastPlaybackDiagnosticFailure([bridge])).toBeUndefined();
});
