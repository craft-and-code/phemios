import { afterEach, expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import type { AccountSession } from "./server";
const env = vi.hoisted(() => ({
  graph: {
    prime: vi.fn(async () => [0, 0]),
    park: vi.fn(async () => {}),
    setToken: vi.fn(),
    attach: vi.fn(async () => vi.fn()),
    close: vi.fn(async () => {}),
  },
}));
vi.mock("./media-pcm", async () => ({
  ...(await vi.importActual("./media-pcm")),
  createPcmGraph: vi.fn(async () => env.graph),
}));
vi.mock("../platform/desktop", () => ({
  isNative: () => true,
  getRuntimeInfo: async () => ({ capabilities: ["media_dsp_f64_v1", "media_pcm_ingress_v1"] }),
  mediaDspRequest: vi.fn(),
  openMediaProxy: vi.fn(),
  closeMediaProxy: vi.fn(),
}));
import { createMediaDsp } from "./media-dsp";
const owner = {
  server: "https://fictional.example",
  nativeSession: "one",
  account: { id: "one", username: "One", role: "user" },
} as AccountSession;
const ready = {
  revision: 1,
  ready: true,
  suspended: false,
  inputRate: 48000,
  outputRate: 48000,
  processedFrames: 0,
  error: "",
};
let dispose = () => {};
afterEach(() => {
  dispose();
  vi.clearAllMocks();
});
function fixture() {
  const [session, setSession] = createSignal<AccountSession | undefined>(owner);
  const call = vi.fn(
    async (_source: string, _owner: AccountSession, _action: any): Promise<unknown> => ready,
  );
  const pause = vi.fn(async () => {}),
    error = vi.fn();
  const dsp = createRoot((end) => {
    dispose = end;
    return createMediaDsp({
      owner: session,
      source: () => "local",
      device: () => "",
      policy: () => "dsp",
      volume: async () => 0.4,
      profile: async () => "profile",
      revision: () => 0,
      call,
      pause,
      error,
    });
  });
  return { dsp, call, pause, error, setSession };
}
function packet(token: string, sequence = 1, route = "main") {
  return { token, sequence, route, voice: "decoder-one", active: true, samples: [0.25, -0.25] };
}
it("primes a silent input and serializes PCM commands before the native blocking pool", async () => {
  const f = fixture();
  await f.dsp.prepare();
  const token = f.dsp.relay()!.token;
  expect(f.call.mock.calls[0]?.[2]).toMatchObject({
    kind: "prepare",
    capture: { token, rate: 48000, route: "main", initial: [0, 0] },
  });
  let release!: () => void;
  f.call.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve(ready);
      }),
  );
  f.dsp.relay()!.submit(packet(token, 1));
  f.dsp.relay()!.submit(packet(token, 2));
  await vi.waitFor(() =>
    expect(f.call.mock.calls.filter((c) => c[2].kind === "frames")).toHaveLength(1),
  );
  release();
  await vi.waitFor(() =>
    expect(f.call.mock.calls.filter((c) => c[2].kind === "frames")).toHaveLength(2),
  );
  expect(
    f.call.mock.calls.filter((c) => c[2].kind === "frames").map((c) => c[2].packet.sequence),
  ).toEqual([1, 2]);
});
it("rejects stale and wrong-route packets before native IPC and expires tokens on a new preparation", async () => {
  const f = fixture();
  await f.dsp.prepare();
  const old = f.dsp.relay()!;
  await f.dsp.prepare(undefined, "embedded");
  const current = f.dsp.relay()!;
  old.submit(packet(old.token));
  current.submit(packet(current.token, 1, "main"));
  await Promise.resolve();
  expect(f.call.mock.calls.filter((c) => c[2].kind === "frames")).toHaveLength(0);
  current.submit(packet(current.token, 1, "embedded"));
  await vi.waitFor(() =>
    expect(f.call.mock.calls.filter((c) => c[2].kind === "frames")).toHaveLength(1),
  );
});
it("a retired prepare cleans up only its capture token after an account change", async () => {
  const f = fixture();
  let release!: (value: unknown) => void;
  f.call.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const preparing = f.dsp.prepare();
  await vi.waitFor(() => expect(f.call).toHaveBeenCalled());
  const token = f.call.mock.calls[0]?.[2].capture.token;
  f.setSession({ ...owner, nativeSession: "two" });
  release(ready);
  await preparing;
  expect(f.call).toHaveBeenLastCalledWith("local", owner, {
    kind: "stop",
    revision: 1,
    capture_token: token,
  });
  expect(f.dsp.processing()).toBe(false);
  expect(env.graph.close).toHaveBeenCalled();
});
it("releases browser outputs only after the embedded decoder acknowledges suspension", async () => {
  const f = fixture();
  await f.dsp.prepare(undefined, "embedded");
  let confirm!: () => void;
  const park = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        confirm = resolve;
      }),
  );
  const unregister = f.dsp.relay()!.registerPark!(park);
  const pending = f.dsp.park();
  expect(park).toHaveBeenCalledOnce();
  confirm();
  await pending;
  expect(env.graph.park).toHaveBeenCalledOnce();
  unregister();
});
it("accepts a park acknowledgement only from its exact opaque capture", async () => {
  const { createPcmParking } = await import("./media-pcm");
  const parking = createPcmParking(),
    send = vi.fn();
  let done = false;
  const pending = parking.park("one", send).then(() => {
    done = true;
  });
  parking.acknowledge("two");
  await Promise.resolve();
  expect(done).toBe(false);
  parking.acknowledge("one");
  await pending;
  expect(send).toHaveBeenCalledOnce();
  parking.dispose();
});
it("an absent decoder acknowledgement refuses handoff instead of leaving the caller waiting", async () => {
  vi.useFakeTimers();
  try {
    const { createPcmParking } = await import("./media-pcm");
    const parking = createPcmParking();
    const pending = parking.park("one", () => {});
    const rejected = expect(pending).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(3000);
    await rejected;
    parking.dispose();
  } finally {
    vi.useRealTimers();
  }
});
