import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createDspDiagnostic } from "./dsp-diagnostic";
import { observationFixture } from "./audio-chain-test-fixtures";
import { benchmarkFixture } from "./dsp-diagnostic-test-fixtures";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import type { AudioObservation } from "./audio-chain";
import type { SourceId } from "./sources";
const settle = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
afterEach(() => vi.useRealTimers());
function harness() {
  let resolve!: (v: unknown) => void;
  const request = vi.fn(
    (_source: SourceId, _owner: unknown, _id: string, _request: string, cancel?: boolean) =>
      cancel
        ? Promise.resolve(null)
        : new Promise<unknown>((yes) => {
            resolve = yes;
          }),
  );
  let dispose!: () => void;
  const value = createRoot((cleanup) => {
    dispose = cleanup;
    const initial = observationFixture();
    initial.state = "paused";
    initial.chain!.state = "paused";
    const [observation, setObservation] = createSignal<AudioObservation>(initial),
      [owner, setOwner] = createSignal(diagnosticOwner("fictional")),
      [source, setSource] = createSignal<SourceId>("local");
    const controller = createDspDiagnostic({
      observation,
      session: owner,
      source,
      capability: async () => true,
      request,
    });
    return { controller, setObservation, setOwner, setSource, observation };
  });
  return { ...value, dispose, request, resolve: (v: unknown) => resolve(v) };
}
it("ignores a success that was already in flight when the user cancelled", async () => {
  const h = harness();
  try {
    await settle();
    const pending = h.controller.profile();
    h.controller.cancelJob();
    h.resolve(benchmarkFixture(h.observation().chain!.id));
    await pending;
    expect(h.controller.benchmark()).toBeNull();
    expect(h.controller.busy()).toBe(false);
  } finally {
    h.dispose();
  }
});
it("cannot publish a retired source response even if the account object is reused", async () => {
  const h = harness();
  try {
    await settle();
    const pending = h.controller.profile();
    h.setSource("server");
    await settle();
    h.resolve(benchmarkFixture(h.observation().chain!.id));
    await pending;
    expect(h.controller.benchmark()).toBeNull();
  } finally {
    h.dispose();
  }
});
it("clears a completed benchmark when a new admitted profile identity is observed", async () => {
  const h = harness();
  try {
    await settle();
    const pending = h.controller.profile();
    h.resolve(benchmarkFixture(h.observation().chain!.id));
    await pending;
    expect(h.controller.benchmark()).not.toBeNull();
    const next = observationFixture();
    next.chain!.id += "/new-profile";
    h.setObservation(next);
    await settle();
    expect(h.controller.benchmark()).toBeNull();
  } finally {
    h.dispose();
  }
});
it("stops real observation on pause and uses no samples after its time limit", async () => {
  vi.useFakeTimers();
  const h = harness();
  try {
    await settle();
    h.setObservation(observationFixture());
    await settle();
    h.controller.start();
    await settle();
    expect(h.controller.measured()?.samples).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    h.setObservation(observationFixture());
    await settle();
    expect(h.controller.measured()?.samples).toBe(2);
    const paused = observationFixture();
    paused.state = "paused";
    paused.chain!.state = "paused";
    h.setObservation(paused);
    await settle();
    expect(h.controller.running()).toBe(false);
    h.setObservation(observationFixture());
    await settle();
    h.controller.start();
    await settle();
    await vi.advanceTimersByTimeAsync(30000);
    expect(h.controller.running()).toBe(false);
    const result = h.controller.measured();
    h.setObservation(observationFixture());
    await settle();
    expect(h.controller.measured()).toBe(result);
  } finally {
    h.dispose();
  }
});
