import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPlaybackAlarms } from "./playback-alarms";
import { alarmDate, alarmSelection } from "./alarm-model";
import type { QueueSearchItem } from "./queue-search";
const start = 1700000000000;
const id = "01234567-89ab-cdef-0123-456789abcdef";
const row: QueueSearchItem = {
  key: "release:sample",
  reference: "release:sample",
  source: "server",
  title: "An album",
  detail: "",
};
const disposers: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
});
afterEach(() => {
  disposers.splice(0).forEach((end) => end());
  vi.useRealTimers();
});
function host(
  options: {
    raw?: string;
    wake?: string;
    play?: (selection: QueueSearchItem, current: () => boolean) => Promise<void>;
    quota?: boolean;
  } = {},
) {
  const values = new Map<string, string>();
  if (options.raw) values.set("phemios.alarms.v1:one", options.raw);
  const play = vi.fn(options.play ?? (async () => {}));
  return createRoot((end) => {
    disposers.push(end);
    const [scope, setScope] = createSignal<
      { owner: string; source: "server"; identity: object } | undefined
    >({ owner: "one", source: "server", identity: {} });
    const alarms = createPlaybackAlarms({
      scope,
      allowed: () => !!scope(),
      storage: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
          if (options.quota) throw Error("quota");
          values.set(key, value);
        },
      },
      play,
      id: () => id,
      wake: () => options.wake,
    });
    return { ...alarms, values, play, setScope };
  });
}
function stored(at: number, status = "scheduled", os = false) {
  return JSON.stringify({
    version: 1,
    owner: "one",
    items: [{ id, at, selection: row, status, message: "", os }],
  });
}
it("claims once before starting and never replays a completed alarm after reload", async () => {
  const alarm = host();
  expect(alarm.add(start + 2000, row)).toBe(true);
  await vi.advanceTimersByTimeAsync(1999);
  expect(alarm.play).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(alarm.play).toHaveBeenCalledOnce();
  expect(alarm.items()[0]?.status).toBe("started");
  const restored = host({ raw: alarm.values.get("phemios.alarms.v1:one")! });
  await vi.advanceTimersByTimeAsync(2000);
  expect(restored.play).not.toHaveBeenCalled();
});
it("marks old app-only alarms missed and admits only the exact timely OS wake id", async () => {
  const ordinary = host({ raw: stored(start - 1000) }),
    wrong = host({ raw: stored(start - 1000, "scheduled", true), wake: "other" });
  const wake = host({ raw: stored(start - 1000, "scheduled", true), wake: id });
  const expired = host({ raw: stored(start - 61000, "scheduled", true), wake: id });
  const unarmed = host({ raw: stored(start - 1000, "arming", true), wake: id });
  await vi.advanceTimersByTimeAsync(1);
  for (const other of [ordinary, wrong, expired, unarmed]) {
    expect(other.items()[0]?.status).toBe("missed");
    expect(other.play).not.toHaveBeenCalled();
  }
  expect(wake.play).toHaveBeenCalledOnce();
  expect(wake.items()[0]?.status).toBe("started");
});
it("keeps OS activation inert until its registration has been acknowledged", async () => {
  const alarm = host();
  expect(alarm.add(start + 1000, row, { id, os: true })).toBe(true);
  await vi.advanceTimersByTimeAsync(2000);
  expect(alarm.play).not.toHaveBeenCalled();
  expect(alarm.activate(id)).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(alarm.play).toHaveBeenCalledOnce();
});
it("cancels a pending selection before removal and cannot publish into a replacement owner", async () => {
  let complete!: () => void, current!: () => boolean;
  const alarm = host({
    play: async (_row, valid) => {
      current = valid;
      await new Promise<void>((resolve) => {
        complete = resolve;
      });
    },
  });
  alarm.add(start + 1000, row);
  await vi.advanceTimersByTimeAsync(1000);
  expect(current()).toBe(true);
  alarm.retire(id);
  expect(current()).toBe(false);
  expect(alarm.remove(id)).toBe(true);
  alarm.setScope({ owner: "two", source: "server", identity: {} });
  complete();
  await vi.advanceTimersByTimeAsync(1);
  expect(alarm.items()).toEqual([]);
});
it("preserves malformed stores and never starts when its durable claim cannot be saved", async () => {
  const broken = host({ raw: '{"version":2}' });
  expect(broken.available()).toBe(false);
  expect(broken.add(start + 1000, row)).toBe(false);
  expect(broken.values.get("phemios.alarms.v1:one")).toBe('{"version":2}');
  const quota = host({ quota: true });
  expect(quota.add(start + 1000, row)).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(quota.play).not.toHaveBeenCalled();
  expect(quota.error()).toBe("quota");
});
it("retains selector identity and refuses mismatched origins and impossible civil dates", () => {
  expect(alarmSelection({ ...row, password: "discarded" }, "server")).toEqual(row);
  expect(() => alarmSelection(row, "local")).toThrow();
  expect(() => alarmSelection({ ...row, collection: "collection:other" }, "server")).toThrow();
  expect(() => alarmDate("2026-02-30T07:30")).toThrow();
  expect(() => alarmDate("2026-13-01T07:30")).toThrow();
  expect(Number.isFinite(alarmDate("2026-11-04T07:30"))).toBe(true);
});

it("keeps the selected collection ID for future alarm playback and admits legacy name-only alarms", () => {
  const { reference: _reference, ...base } = row;
  const choice = { ...base, collection: "Morning songs" };
  const collectionId = `collection-${"a".repeat(64)}`;
  expect(alarmSelection({ ...choice, collectionId }, "server")).toMatchObject({
    collectionId,
    key: collectionId,
  });
  expect(alarmSelection(choice, "server").collection).toBe("Morning songs");
  expect(() => alarmSelection({ ...choice, collectionId: "invalid" }, "server")).toThrow();
  expect(() => alarmSelection({ ...row, collectionId }, "server")).toThrow();
});
it("starts the latest timely alarm after a delayed tick instead of letting an expired one hide it", async () => {
  const alarm = host();
  expect(alarm.add(start + 1000, row, { id: "first", os: false })).toBe(true);
  expect(alarm.add(start + 2000, row, { id: "collision", os: false })).toBe(false);
  expect(alarm.add(start + 120000, row, { id: "second", os: false })).toBe(true);
  vi.setSystemTime(start + 120000);
  await vi.advanceTimersByTimeAsync(1000);
  expect(alarm.items().find((item) => item.id === "first")?.status).toBe("missed");
  expect(alarm.items().find((item) => item.id === "second")?.status).toBe("started");
  expect(alarm.play).toHaveBeenCalledOnce();
});

it("rearms a named weekly radio on the next selected non-holiday, including after a missed start", async () => {
  const first = new Date(2026, 4, 6, 7, 30).getTime();
  vi.setSystemTime(first - 1000);
  const alarm = host();
  const radio = {
    uuid: "5eb9d6fa-c2c6-43a8-81ee-dde5b2788824",
    name: "Radio Exemple",
    country: "France",
    tags: "",
    codec: "MP3",
    bitrate: 128,
  };
  const choice = {
    key: radio.uuid,
    title: radio.name,
    source: "server" as const,
    detail: "",
    radio,
  };
  expect(
    alarm.add(undefined, choice, {
      id,
      os: false,
      name: "Matin",
      repeat: { weekdays: [3, 5], time: "07:30", skipHolidays: true, country: "FR" },
    }),
  ).toBe(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(alarm.play.mock.calls[0]?.[0].radio?.uuid).toBe(radio.uuid);
  expect(alarm.items()[0]).toMatchObject({
    name: "Matin",
    status: "scheduled",
    at: +new Date(2026, 4, 13, 7, 30),
  });
  vi.setSystemTime(new Date(2026, 4, 14, 8));
  const restored = host({ raw: alarm.values.get("phemios.alarms.v1:one")! });
  expect(restored.items()[0]?.at).toBe(+new Date(2026, 4, 15, 7, 30));
  expect(restored.play).not.toHaveBeenCalled();
});

it("edits one scheduled entry in place and refuses collisions without losing its old deadline", async () => {
  const alarms = host();
  expect(alarms.add(start + 1000, row, { id: "first", os: false, name: "Before" })).toBe(true);
  expect(alarms.add(start + 120000, row, { id: "second", os: false })).toBe(true);
  const previous = alarms.items()[0]!;
  expect(
    alarms.prepare(start + 120000, row, { id: previous.id, os: false }, previous),
  ).toBeUndefined();
  expect(alarms.items()[0]).toBe(previous);
  const next = alarms.prepare(
    start + 60000,
    row,
    { id: previous.id, os: false, name: "After" },
    previous,
  )!;
  expect(alarms.replace(previous, next)).toBe(true);
  expect(alarms.items()[0]).toMatchObject({ id: "first", name: "After", at: start + 60000 });
  expect(alarms.replace(previous, next)).toBe(false);
  await vi.advanceTimersByTimeAsync(1000);
  expect(alarms.play).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(59000);
  expect(alarms.play).toHaveBeenCalledOnce();
});
