import { createMemo, createRoot, createSignal } from "solid-js";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { createDeviceVolume, parseDeviceVolume } from "./device-volume";
const level = (value: number, device = "coreaudio:one") => ({
  device,
  level: { scalar: value, decibels: null },
});
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
let dispose = () => {};
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  dispose();
  vi.useRealTimers();
});
function fixture(
  call = vi
    .fn<(device: string, expected?: string, scalar?: number) => Promise<unknown>>()
    .mockResolvedValue(level(0.4)),
  enabled = true,
) {
  return createRoot((cleanup) => {
    dispose = cleanup;
    const [device, setDevice] = createSignal("coreaudio:one");
    const identity = createMemo(() => ({ device: device() }));
    const model = createDeviceVolume({ identity, device, enabled: () => enabled, call });
    return { model, call, setDevice };
  });
}
it("reads external device-volume changes without issuing a setter", async () => {
  const h = fixture();
  await settle();
  expect(h.model.snapshot()?.level?.scalar).toBe(0.4);
  h.call.mockResolvedValue(level(0.2));
  await h.model.refresh();
  expect(h.model.snapshot()?.level?.scalar).toBe(0.2);
  expect(h.call.mock.calls.every((args) => args.length === 1)).toBe(true);
});
it("coalesces unsent slider movements and uses the observed endpoint identity", async () => {
  const call = vi
    .fn<(d: string, e?: string, v?: number) => Promise<unknown>>()
    .mockResolvedValue(level(0.4));
  const h = fixture(call);
  await settle();
  let finish!: (value: unknown) => void;
  call.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = h.model.choose(0.2);
  await h.model.choose(0.6);
  await h.model.choose(0.9);
  finish(level(0.2));
  await first;
  expect(call.mock.calls.filter((a) => a.length === 3).map((a) => a[2])).toEqual([0.2, 0.9]);
  expect(call.mock.calls.at(-1)).toEqual(["coreaudio:one", "coreaudio:one", 0.9]);
});
it("retires old-device replies and unsent writes when the selected output changes", async () => {
  const call = vi
    .fn<(d: string, e?: string, v?: number) => Promise<unknown>>()
    .mockResolvedValue(level(0.4));
  const h = fixture(call);
  await settle();
  let finish!: (value: unknown) => void;
  call.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = h.model.choose(0.1);
  await h.model.choose(0.8);
  h.setDevice("coreaudio:two");
  await settle();
  finish(level(0.1));
  await pending;
  expect(call.mock.calls.filter((a) => a[2] === 0.8)).toHaveLength(0);
  expect(h.model.snapshot()?.level?.scalar).not.toBe(0.1);
});
it("never reads or writes a disabled original-word route", async () => {
  const h = fixture(undefined, false);
  await settle();
  await h.model.choose(0.5);
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.call).not.toHaveBeenCalled();
});
it("rejects malformed driver levels rather than presenting an invented percentage", () => {
  for (const raw of [
    null,
    {},
    level(NaN),
    level(-0.1),
    level(1.1),
    { device: "coreaudio:one", level: { scalar: 0.5, decibels: Infinity } },
  ])
    expect(() => parseDeviceVolume(raw)).toThrow();
  expect(parseDeviceVolume({ device: "coreaudio:one", level: null }).level).toBeNull();
});
