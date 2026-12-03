import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHomeCalendar } from "./calendar";
import { calendarFeed, calendarSources, getRuntimeInfo } from "../platform/desktop";
import { parseCalendarInWorker } from "./calendar-read";
import type { AccountSession } from "../library/server";
vi.mock("../platform/desktop", () => ({
  calendarFeed: vi.fn(),
  calendarSources: vi.fn(),
  getRuntimeInfo: vi.fn(),
  isNative: () => true,
}));
vi.mock("./calendar-read", () => ({ parseCalendarInWorker: vi.fn() }));
const owner = (): AccountSession => ({
  server: "https://music.example",
  nativeSession: "opaque",
  account: { id: "listener", username: "Listener", role: "user" },
});
const settle = async () => {
  for (let i = 0; i < 24; i++) await Promise.resolve();
};
let dispose = () => {};
beforeEach(() => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({
    bridgeVersion: 1,
    name: "Phémios",
    version: "0.3.1",
    native: true,
    capabilities: ["calendar_subscriptions"],
  });
  vi.mocked(calendarSources).mockResolvedValue([{ id: 1, name: "Personal" }]);
  vi.mocked(calendarFeed).mockResolvedValue("fixture");
  vi.mocked(parseCalendarInWorker).mockResolvedValue({
    events: [{ id: "one", title: "Private event", start: 1, end: 2, allDay: false, location: "" }],
    partial: false,
  });
});
afterEach(() => {
  dispose();
  vi.resetAllMocks();
});
it("keeps subscription data under its exact owner and hides it immediately on replacement", async () => {
  const [session, setSession] = createSignal<AccountSession | undefined>(owner());
  const calendar = createRoot((cleanup) => {
    dispose = cleanup;
    return createHomeCalendar({ owner: session, source: () => "local", visible: () => true });
  });
  await settle();
  expect(calendar.events()[0]?.title).toBe("Private event");
  let finish!: (raw: unknown) => void;
  vi.mocked(calendarSources).mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  const pending = calendar.refresh();
  await settle();
  setSession(undefined);
  expect(calendar.events()).toEqual([]);
  finish([{ id: 1, name: "Personal" }]);
  await pending;
  expect(calendar.events()).toEqual([]);
});
it("reports errors for unavailable feeds and cancels parse admission when the widget is hidden", async () => {
  const [visible, setVisible] = createSignal(true);
  const session = owner();
  const calendar = createRoot((cleanup) => {
    dispose = cleanup;
    return createHomeCalendar({ owner: () => session, source: () => "server", visible });
  });
  await settle();
  vi.mocked(calendarFeed).mockRejectedValueOnce(Error("HTTPS unavailable"));
  await calendar.refresh();
  expect(calendar.error()).toContain("Personal");
  expect(calendar.error()).toContain("HTTPS unavailable");
  let signal!: AbortSignal;
  vi.mocked(parseCalendarInWorker).mockImplementationOnce((_text, held) => {
    signal = held;
    return new Promise(() => {});
  });
  void calendar.refresh();
  await settle();
  setVisible(false);
  expect(signal.aborted).toBe(true);
  expect(calendar.events()).toEqual([]);
});

it.each(["owner", "source", "visibility"] as const)(
  "retires partial coverage on a calendar %s change",
  async (change) => {
    const [session, setSession] = createSignal(owner()),
      [source, setSource] = createSignal<"local" | "server">("server"),
      [visible, setVisible] = createSignal(true);
    vi.mocked(parseCalendarInWorker).mockResolvedValue({ events: [], partial: true });
    const calendar = createRoot((cleanup) => {
      dispose = cleanup;
      return createHomeCalendar({ owner: session, source, visible });
    });
    await settle();
    expect(calendar.partial()).toBe(true);
    // Hold the successor read so its unobserved coverage cannot clear the old flag for us.
    vi.mocked(getRuntimeInfo).mockImplementationOnce(() => new Promise(() => {}));
    if (change === "owner") setSession(owner());
    else if (change === "source") setSource("local");
    else setVisible(false);
    expect(calendar.events()).toEqual([]);
    expect(calendar.partial()).toBe(false);
  },
);
