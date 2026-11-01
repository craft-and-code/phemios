import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createDspFeedback, type DspEvent } from "../../packages/ui/use-dsp-feedback";
import { parseDspFeedback } from "../../packages/ui/dsp-feedback";
import { feedback } from "./dsp-feedback.test-support";
it("retains observer ownership across incidental updates and rejects retired native events", async () => {
  await createRoot(async (dispose) => {
    const [context, setContext] = createSignal({ id: 1, active: true, other: 0 });
    const receivers: ((event: DspEvent) => void)[] = [],
      closers: (() => void)[] = [];
    const subscribe = vi.fn(async (receive: (event: DspEvent) => void) => {
      receivers.push(receive);
      const close = vi.fn();
      closers.push(close);
      return close;
    });
    const observed = createDspFeedback(
      () => context().id,
      () => context().active,
      subscribe,
    );
    await Promise.resolve();
    receivers[0]!({ request_id: 99, feedback: feedback() });
    expect(observed.value()).toBeNull();
    receivers[0]!({ request_id: 1, feedback: feedback() });
    expect(observed.value()?.source_gain_db).toBe(-2);
    setContext({ id: 1, active: true, other: 1 });
    await Promise.resolve();
    expect(subscribe).toHaveBeenCalledTimes(1);
    setContext({ id: 2, active: true, other: 1 });
    await Promise.resolve();
    expect(observed.value()).toBeNull();
    expect(closers[0]).toHaveBeenCalledOnce();
    receivers[0]!({ request_id: 1, feedback: feedback() });
    expect(observed.value()).toBeNull();
    receivers[1]!({ request_id: 2, feedback: feedback() });
    expect(observed.value()).not.toBeNull();
    setContext({ id: 2, active: false, other: 1 });
    await Promise.resolve();
    expect(observed.value()).toBeNull();
    dispose();
  });
});
it("cleans up a registration that resolves after its owner has retired", async () => {
  await createRoot(async (dispose) => {
    let complete!: (close: () => void) => void;
    const close = vi.fn();
    const [active, setActive] = createSignal(true);
    createDspFeedback(
      () => 1,
      active,
      () =>
        new Promise((done) => {
          complete = done;
        }),
    );
    await Promise.resolve();
    setActive(false);
    complete(close);
    await Promise.resolve();
    expect(close).toHaveBeenCalledOnce();
    dispose();
  });
});
it("clears malformed observations visibly and accepts digital silence without an invented zero dB reading", () => {
  const value = feedback();
  value.input_rms_dbfs = [null, null];
  expect(parseDspFeedback(value)?.input_rms_dbfs).toEqual([null, null]);
  expect(parseDspFeedback(undefined)).toBeNull();
  expect(() => parseDspFeedback({ ...value, output_frames: -1 })).toThrow();
  expect(() => parseDspFeedback({ ...value, output_rms_dbfs: [NaN, 0] })).toThrow();
  expect(() => parseDspFeedback({ ...value, stage: "device" })).toThrow();
});

it("reports synchronous listener failures without escaping the observer lifecycle", async () => {
  await createRoot(async (dispose) => {
    const observed = createDspFeedback(
      () => 1,
      () => true,
      () => {
        throw Error("listener unavailable");
      },
    );
    await Promise.resolve();
    expect(observed.error()).toContain("listener unavailable");
    expect(observed.value()).toBeNull();
    dispose();
  });
});

it("retires a rejected registration before late callbacks can revive its data", async () => {
  await createRoot(async (dispose) => {
    let receive: ((event: DspEvent) => void) | undefined;
    const observed = createDspFeedback(
      () => 1,
      () => true,
      (callback) => {
        receive = callback;
        return Promise.reject(Error("registration failed"));
      },
    );
    await Promise.resolve();
    await Promise.resolve();
    receive?.({ request_id: 1, feedback: feedback() });
    expect(observed.value()).toBeNull();
    expect(observed.error()).toContain("registration failed");
    dispose();
  });
});

it("reports cleanup failures without replacing the successor observer or leaking rejections", async () => {
  const failure = Error("listener already removed");
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await createRoot(async (dispose) => {
      const [owner, setOwner] = createSignal(1);
      const observed = createDspFeedback(
        owner,
        () => true,
        async () => {
          const id = owner();
          return () => {
            if (id === 1) throw failure;
          };
        },
      );
      await Promise.resolve();
      setOwner(2);
      await Promise.resolve();
      await Promise.resolve();
      expect(warning).toHaveBeenCalledWith(expect.any(String), failure);
      expect(observed.error()).toBe("");
      expect(observed.value()).toBeNull();
      dispose();
    });
  } finally {
    warning.mockRestore();
  }
});

it("retains native output width while refusing malformed multichannel diagnostics", () => {
  expect(parseDspFeedback({ ...feedback(), output_channels: 8 })?.output_channels).toBe(8);
  expect(parseDspFeedback(feedback())).not.toBeNull();
  for (const output_channels of [0, 1, 9, 2.5, null, "8"])
    expect(() => parseDspFeedback({ ...feedback(), output_channels })).toThrow();
});
