import { expect, it, vi } from "vitest";
import { RoomCaptureController, measurementForSpeaker } from "../../packages/ui/room-capture";
import { deferred } from "./equalizer-editor.test-support";
const settings = { input: "mic", output: "speakers", input_channel: 1, output_channel: 0 };
const response = JSON.stringify({
  version: 1,
  room_measurement: { text: "20 -2\n100 -1", source: "microphone_multisine_v1" },
});
it("capture stays explicit, forwards calibration once, and never applies a playback profile", async () => {
  const service = vi.fn(async () => response),
    measured = vi.fn(),
    busy = vi.fn();
  const model = new RoomCaptureController({ service, measured, busy }, () => {});
  expect(service).not.toHaveBeenCalled();
  await model.calibration(async () => "20 1\n100 2");
  await model.capture(settings);
  expect(service).toHaveBeenCalledWith({
    action: "room_capture",
    request_id: expect.any(String),
    ...settings,
    calibration: "20 1\n100 2",
  });
  expect(measured).toHaveBeenCalledWith("20 -2\n100 -1", "microphone_multisine_v1", 0);
  expect(model.state.busy).toBe(false);
  expect(busy).toHaveBeenLastCalledWith(false);
});
it("Cancel reaches the native service while acquisition remains busy until it acknowledges", async () => {
  const pending = deferred<string>(),
    service = vi.fn((r: Record<string, unknown>) =>
      r.action === "room_cancel"
        ? Promise.resolve("{}")
        : pending.promise.then((text) => {
            if (text === "cancelled") throw Error("cancelled");
            return text;
          }),
    ),
    measured = vi.fn();
  const model = new RoomCaptureController({ service, measured, busy: vi.fn() }, () => {});
  const job = model.capture(settings);
  expect(model.state.capturing).toBe(true);
  model.cancel();
  expect(service).toHaveBeenCalledWith({ action: "room_cancel", request_id: expect.any(String) });
  expect(model.state.busy).toBe(true);
  pending.resolve("cancelled");
  await job;
  expect(model.state.busy).toBe(false);
  expect(measured).not.toHaveBeenCalled();
  expect(model.state.error).toContain("cancelled");
});
it("retired capture replies cannot replace measurements or release a successor's busy state", async () => {
  const old = deferred<string>(),
    next = deferred<string>(),
    measured = vi.fn();
  let n = 0;
  const service = vi.fn((r: Record<string, unknown>) =>
    r.action === "room_cancel" ? Promise.resolve("{}") : ++n === 1 ? old.promise : next.promise,
  );
  const model = new RoomCaptureController({ service, measured, busy: vi.fn() }, () => {});
  const first = model.capture(settings);
  model.retire();
  const second = model.capture(settings);
  old.resolve(response);
  await first;
  expect(model.state.busy).toBe(true);
  expect(measured).not.toHaveBeenCalled();
  next.resolve(response);
  await second;
  expect(measured).toHaveBeenCalledTimes(1);
  expect(model.state.busy).toBe(false);
});
it("malformed inventory and microphone replies remain visible errors", async () => {
  const measured = vi.fn(),
    model = new RoomCaptureController(
      { service: async () => "{}", measured, busy: vi.fn() },
      () => {},
    );
  await model.devices();
  expect(model.state.devices).toBeNull();
  expect(model.state.error).toContain("inventory");
  await model.capture(settings);
  expect(model.state.error).toContain("reply");
  expect(measured).not.toHaveBeenCalled();
});

it("Cancel discards success already in flight without releasing native ownership early", async () => {
  const pending = deferred<string>(),
    measured = vi.fn();
  const model = new RoomCaptureController(
    {
      service: (r) => (r.action === "room_cancel" ? Promise.resolve("{}") : pending.promise),
      measured,
      busy: vi.fn(),
    },
    () => {},
  );
  const job = model.capture(settings);
  model.cancel();
  expect(model.state.busy).toBe(true);
  pending.resolve(response);
  await job;
  expect(measured).not.toHaveBeenCalled();
  expect(model.state.busy).toBe(false);
});

it("a microphone measurement cannot silently become the other speaker's correction", () => {
  const right = { text: "20 -2", source: "microphone_multisine_v1", speaker: 1 };
  expect(measurementForSpeaker(right, 0).text).toBe("");
  expect(measurementForSpeaker(right, 1)).toEqual(right);
  const imported = { ...right, source: "user_import", speaker: null };
  expect(measurementForSpeaker(imported, 0)).toEqual(imported);
});

it("a retired controller cancels only its own unique capture request", async () => {
  const first = deferred<string>(),
    second = deferred<string>();
  let count = 0;
  const service = vi.fn((r: Record<string, unknown>) =>
    r.action === "room_cancel"
      ? Promise.resolve("{}")
      : ++count === 1
        ? first.promise
        : second.promise,
  );
  const model = new RoomCaptureController({ service, measured: vi.fn(), busy: vi.fn() }, () => {});
  const a = model.capture(settings);
  model.retire();
  const b = model.capture(settings);
  const starts = service.mock.calls.map((c) => c[0]).filter((r) => r.action === "room_capture"),
    cancel = service.mock.calls.map((c) => c[0]).find((r) => r.action === "room_cancel");
  expect(starts[0]?.request_id).not.toBe(starts[1]?.request_id);
  expect(cancel?.request_id).toBe(starts[0]?.request_id);
  first.resolve(response);
  second.resolve(response);
  await Promise.all([a, b]);
});
