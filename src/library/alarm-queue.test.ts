import { expect, it, vi } from "vitest";
import { alarmSelection, parseAlarms } from "./alarm-model";
import { captureAlarmQueue, MAX_ALARM_QUEUE, resolveAlarmQueue } from "./alarm-queue";
import type { PlayableSelection } from "./playback-selection";

const track = (reference: string): PlayableSelection => ({
  reference,
  album: null,
  title: "Song",
  artist: "Band",
  number: 1,
  albumTotal: 1,
});
const station = {
  uuid: "01234567-89ab-cdef-0123-456789abcdef",
  name: "Radio exemple",
  country: "France",
  tags: "jazz",
  codec: "MP3",
  bitrate: 128,
};
const radioRef = `radio:@phemios/server/${station.uuid}`;

it("retains queue order, repeated tracks and radio in an independently restored alarm", async () => {
  const rows = [
    track("track:b"),
    { ...track(radioRef), radio: station },
    track("track:b"),
    track("track:a"),
  ];
  const alarmQueue = captureAlarmQueue(rows, "server");
  const selection = alarmSelection({ source: "server", title: "Queue", alarmQueue }, "server");
  rows.reverse();
  const raw = JSON.stringify({
    version: 1,
    owner: "fixture",
    items: [
      {
        id: "alarm",
        at: 1700000000000,
        selection,
        status: "scheduled",
        message: "",
      },
    ],
  });
  const [saved] = parseAlarms(raw, "fixture", "server");
  const read = vi.fn(async (reference) => ({ items: [{ reference }] }));
  const value = await resolveAlarmQueue(saved!.selection.alarmQueue!, "server", read, () => true);
  expect(value?.items).toEqual([
    { reference: "track:b" },
    { reference: radioRef, radio: expect.objectContaining({ name: station.name }) },
    { reference: "track:b" },
    { reference: "track:a" },
  ]);
  expect(read.mock.calls).toEqual([["track:b"], ["track:a"]]);
});

it("refuses entries from another library, rejects mixed selectors and retires interrupted reads", async () => {
  expect(() => captureAlarmQueue([track("track:@phemios/local/other")], "server")).toThrow();
  expect(() =>
    captureAlarmQueue(
      Array.from({ length: MAX_ALARM_QUEUE + 1 }, () => track("track:a")),
      "server",
    ),
  ).toThrow();
  expect(() =>
    alarmSelection(
      { title: "Queue", source: "server", reference: "track:a", alarmQueue: ["track:b"] },
      "server",
    ),
  ).toThrow();
  await expect(
    resolveAlarmQueue(
      ["track:a"],
      "server",
      async () => ({ items: [{ reference: "track:new" }] }),
      () => true,
    ),
  ).rejects.toThrow();
  let active = true;
  const read = vi.fn(async () => {
    active = false;
    return { items: [{ reference: "track:a" }] };
  });
  await expect(
    resolveAlarmQueue(["track:a", "track:b"], "server", read, () => active),
  ).resolves.toBeUndefined();
  expect(read).toHaveBeenCalledExactlyOnceWith("track:a");
});
