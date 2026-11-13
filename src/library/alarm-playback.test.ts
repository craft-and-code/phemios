import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAlarmPlayback } from "./alarm-playback";
import { alarmJob, getRuntimeInfo } from "../platform/desktop";
import { readLibrarySelection } from "./selection-read";
import type { AccountSession } from "./server";
import type { createPlayback } from "./playback";
vi.mock("../platform/desktop", () => ({
  alarmJob: vi.fn(async () => {}),
  getRuntimeInfo: vi.fn(),
}));
vi.mock("./selection-read", () => ({ readLibrarySelection: vi.fn(async () => ({ tracks: [] })) }));
const owner: AccountSession = {
  nativeSession: "fictional-session",
  server: "https://music.example",
  account: { id: "listener", username: "Listener", role: "user" },
};
const selection = {
  key: "release:sample",
  reference: "release:@phemios/local/sample",
  title: "Sample",
  detail: "",
  source: "local" as const,
};
let dispose = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1700000000000);
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    native: true,
    name: "Phémios",
    version: "test",
    bridgeVersion: 1,
    osAlarms: { supported: true, wakeId: null },
  });
  vi.mocked(alarmJob).mockResolvedValue();
});
afterEach(() => {
  dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("puts native cleanup inside playback admission so a later Stop retires its selection", async () => {
  let finish!: () => void,
    admitted = true;
  const readSelection = vi.fn(async (load: (current: () => boolean) => Promise<unknown>) => {
    await load(() => admitted);
  });
  const player = {
    busy: () => false,
    canStart: () => true,
    error: () => "",
    readSelection,
  } as unknown as ReturnType<typeof createPlayback>;
  const alarms = createRoot((end) => {
    dispose = end;
    return createAlarmPlayback({
      session: () => owner,
      sessionFor: () => owner,
      source: () => "local",
      chooseSource: () => {},
      albums: () => [],
      scannedAt: () => 1,
      player,
      cancelSleep: () => {},
    });
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(await alarms.add(Date.now() + 61000, selection, true)).toBe(true);
  vi.mocked(alarmJob).mockImplementation(
    async () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await vi.advanceTimersByTimeAsync(61000);
  expect(readSelection).toHaveBeenCalledOnce();
  admitted = false;
  finish();
  await vi.advanceTimersByTimeAsync(1);
  expect(readLibrarySelection).not.toHaveBeenCalled();
  expect(alarms.items()[0]?.status).toBe("failed");
});

it("starts a scheduled radio with the wake envelope on its owning source", async () => {
  const radio = {
    uuid: "12345678-1234-4234-8234-123456789abc",
    name: "Example Radio",
    country: "France",
    tags: "",
    codec: "MP3",
    bitrate: 128,
  };
  const readSelection = vi.fn(
    async (...args: Parameters<ReturnType<typeof createPlayback>["readSelection"]>) => {
      expect(args.slice(1)).toEqual(["local", undefined, true]);
      expect(await args[0](() => true)).toEqual({
        items: [{ radio, reference: "radio:@phemios/local/" + radio.uuid }],
      });
    },
  );
  const cancelSleep = vi.fn();
  const alarms = createRoot((end) => {
    dispose = end;
    return createAlarmPlayback({
      session: () => owner,
      sessionFor: () => owner,
      source: () => "local",
      chooseSource: () => {},
      albums: () => [],
      scannedAt: () => 1,
      player: {
        busy: () => false,
        canStart: () => true,
        error: () => "",
        readSelection,
      } as unknown as ReturnType<typeof createPlayback>,
      cancelSleep,
    });
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(
    await alarms.add(
      Date.now() + 61_000,
      {
        key: radio.uuid,
        title: radio.name,
        detail: "",
        source: "local",
        radio,
      },
      false,
    ),
  ).toBe(true);
  await vi.advanceTimersByTimeAsync(61_000);
  expect(cancelSleep).toHaveBeenCalledOnce();
  expect(readSelection).toHaveBeenCalledOnce();
  expect(readLibrarySelection).not.toHaveBeenCalled();
  expect(alarms.items()[0]?.status).toBe("started");
});

it("restores only the authenticated source whose retained alarm matches the OS wake id", async () => {
  const id = "01234567-89ab-cdef-0123-456789abcdef";
  const local = {
    ...selection,
    source: "local" as const,
    reference: "release:@phemios/local/sample",
  };
  const { accountPreferenceOwner } = await import("./account-preferences");
  const { alarmStorageKey } = await import("./alarm-model");
  localStorage.setItem(
    alarmStorageKey(accountPreferenceOwner(owner, "local")!),
    JSON.stringify({
      version: 1,
      owner: accountPreferenceOwner(owner, "local"),
      items: [
        { id, at: Date.now() - 1000, selection: local, status: "scheduled", message: "", os: true },
      ],
    }),
  );
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    native: true,
    name: "Phémios",
    version: "test",
    bridgeVersion: 1,
    osAlarms: { supported: true, wakeId: id, wakeSource: "local" },
  });
  const change = vi.fn(),
    cancelSleep = vi.fn();
  const readSelection = vi.fn(async (load: (current: () => boolean) => Promise<unknown>) => {
    await load(() => true);
  });
  const player = {
    busy: () => false,
    canStart: () => true,
    error: () => "",
    readSelection,
  } as unknown as ReturnType<typeof createPlayback>;
  const alarms = createRoot((end) => {
    dispose = end;
    const [source, setSource] = createSignal<"local" | "server">("server");
    return createAlarmPlayback({
      session: () => owner,
      sessionFor: () => owner,
      source,
      chooseSource: (next) => {
        change(next);
        setSource(next);
      },
      albums: () => [],
      scannedAt: () => 1,
      player,
      cancelSleep,
    });
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(change).toHaveBeenCalledExactlyOnceWith("local");
  expect(alarmJob).toHaveBeenCalledExactlyOnceWith("local", owner, id);
  expect(readLibrarySelection).toHaveBeenCalledOnce();
  expect(vi.mocked(readLibrarySelection).mock.calls[0]?.[0].source).toBe("local");
  expect(alarms.items()[0]?.status).toBe("started");
  expect(cancelSleep).toHaveBeenCalledOnce();
});

it("unloads an expired OS job without starting playback", async () => {
  const { accountPreferenceOwner } = await import("./account-preferences");
  const { alarmStorageKey } = await import("./alarm-model");
  const id = "01234567-89ab-cdef-0123-456789abcdef",
    savedOwner = accountPreferenceOwner(owner, "local")!;
  localStorage.setItem(
    alarmStorageKey(savedOwner),
    JSON.stringify({
      version: 1,
      owner: savedOwner,
      items: [
        { id, at: Date.now() - 120000, selection, status: "scheduled", message: "", os: true },
      ],
    }),
  );
  const readSelection = vi.fn();
  const player = {
    busy: () => false,
    canStart: () => true,
    error: () => "",
    readSelection,
  } as unknown as ReturnType<typeof createPlayback>;
  const alarms = createRoot((end) => {
    dispose = end;
    return createAlarmPlayback({
      session: () => owner,
      sessionFor: () => owner,
      source: () => "local",
      chooseSource: () => {},
      albums: () => [],
      scannedAt: () => 1,
      player,
      cancelSleep: () => {},
    });
  });
  await vi.advanceTimersByTimeAsync(1);
  expect(alarms.items()[0]?.status).toBe("missed");
  expect(alarmJob).toHaveBeenCalledExactlyOnceWith("local", owner, id);
  expect(readSelection).not.toHaveBeenCalled();
});

it("updates the installed job with the same id and restores the old date when registration fails", async () => {
  const alarms = createRoot((end) => {
    dispose = end;
    return createAlarmPlayback({
      session: () => owner,
      sessionFor: () => owner,
      source: () => "local",
      chooseSource: () => {},
      albums: () => [],
      scannedAt: () => 1,
      player: {} as ReturnType<typeof createPlayback>,
      cancelSleep: () => {},
    });
  });
  await vi.advanceTimersByTimeAsync(0);
  const first = Date.now() + 120000,
    second = first + 60000,
    refused = second + 60000;
  expect(await alarms.add(first, selection, true)).toBe(true);
  const initial = alarms.items()[0]!;
  vi.mocked(alarmJob).mockClear();
  expect(await alarms.update(initial, second, selection, true, { name: "Earlier meeting" })).toBe(
    true,
  );
  const updated = alarms.items()[0]!;
  expect(updated).toMatchObject({ id: initial.id, at: second, name: "Earlier meeting" });
  expect(vi.mocked(alarmJob).mock.calls.map((call) => call[3])).toEqual([undefined, second]);
  vi.mocked(alarmJob)
    .mockClear()
    .mockImplementation(async (_source, _owner, _id, at) => {
      if (at === refused) throw Error("registration refused");
    });
  expect(await alarms.update(updated, refused, selection, true)).toBe(false);
  expect(alarms.items()[0]).toBe(updated);
  expect(vi.mocked(alarmJob).mock.calls.map((call) => call[3])).toEqual([
    undefined,
    refused,
    undefined,
    second,
  ]);
  expect(alarms.error()).toBe("registration refused");
});

it("replaces a one-time OS alarm with the next selected weekday without reusing its old date", async () => {
  vi.setSystemTime(new Date(2026, 4, 7, 7, 0));
  const alarms = createRoot((end) => {
    dispose = end;
    return createAlarmPlayback({
      session: () => owner,
      sessionFor: () => owner,
      source: () => "local",
      chooseSource: () => {},
      albums: () => [],
      scannedAt: () => 1,
      player: {} as ReturnType<typeof createPlayback>,
      cancelSleep: () => {},
    });
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(await alarms.add(+new Date(2026, 4, 21, 7, 30), selection, true)).toBe(true);
  const initial = alarms.items()[0]!;
  vi.mocked(alarmJob).mockClear();
  expect(
    await alarms.update(initial, undefined, selection, false, {
      repeat: { weekdays: [4], time: "07:30", skipHolidays: false },
    }),
  ).toBe(true);
  expect(alarms.items()[0]).toMatchObject({
    id: initial.id,
    at: +new Date(2026, 4, 7, 7, 30),
    os: false,
    status: "scheduled",
  });
  expect(alarmJob).toHaveBeenCalledExactlyOnceWith("local", owner, initial.id, undefined);
});
