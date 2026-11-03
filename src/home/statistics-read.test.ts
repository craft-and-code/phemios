import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { readHomeStatistics, homeStatisticsQuery, refreshHomeStatistics } from "./statistics-read";
import type { AccountSession } from "../library/server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner = (): AccountSession => ({
  server: "https://music.example",
  account: { id: "same-user", username: "listener", role: "user" },
});
beforeEach(() => {
  vi.mocked(requestAede).mockReset();
});
it("refuses an old engine rather than deriving personal totals from the public catalogue", async () => {
  vi.mocked(requestAede).mockResolvedValue({ capabilities: [] });
  await expect(readHomeStatistics(owner(), "server", () => true)).rejects.toThrow("reconnectez");
  expect(requestAede).toHaveBeenCalledOnce();
});
it("retires a capability wait before dispatching a replaced owner's private request", async () => {
  let finish!: (value: unknown) => void,
    current = true;
  vi.mocked(requestAede).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = readHomeStatistics(owner(), "server", () => current);
  current = false;
  finish({ capabilities: ["home_statistics_v1"] });
  expect(await pending).toBeUndefined();
  expect(requestAede).toHaveBeenCalledOnce();
});
it("requests only supported limits and a civil timezone under the exact selected owner/source", async () => {
  const session = owner();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["home_statistics_v1"] })
    .mockResolvedValueOnce({});
  await expect(readHomeStatistics(session, "local", () => true)).rejects.toThrow("invalides");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/home-statistics",
    homeStatisticsQuery(false),
    "GET",
    null,
    "local",
    session,
  );
  expect(homeStatisticsQuery()).toMatchObject({
    albums_limit: "100",
    tracks_limit: "100",
    artists_limit: "100",
    genres_limit: "20",
  });
});
it("does not parse or expose a delayed malformed response after retirement", async () => {
  let finish!: (value: unknown) => void,
    current = true;
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["home_statistics_v1"] })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  const pending = readHomeStatistics(owner(), "server", () => current);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  current = false;
  finish({});
  expect(await pending).toBeUndefined();
});

afterEach(() => {
  vi.restoreAllMocks();
});
it("falls back to the actual local offset if the runtime cannot resolve an IANA zone", () => {
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => {
    throw Error("Timezone data unavailable");
  });
  expect(homeStatisticsQuery()).toMatchObject({
    timezone_offset_minutes: String(-new Date().getTimezoneOffset()),
  });
});
it("reads authoritative totals after a retried client declaration is acknowledged", async () => {
  const events: string[] = [];
  let finish!: () => void;
  const pending = refreshHomeStatistics(
    () => true,
    () =>
      new Promise<void>((resolve) => {
        finish = () => {
          events.push("reported");
          resolve();
        };
      }),
    () => {
      events.push("read");
    },
  );
  expect(events).toEqual([]);
  finish();
  await pending;
  expect(events).toEqual(["reported", "read"]);
});
it("does not refresh a replacement account when an earlier declaration retry finishes", async () => {
  let finish!: () => void,
    current = true;
  const read = vi.fn();
  const pending = refreshHomeStatistics(
    () => current,
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    read,
  );
  current = false;
  finish();
  await pending;
  expect(read).not.toHaveBeenCalled();
});

it("global refresh waits for auxiliary widgets as well as statistics", async () => {
  let finish!: () => void;
  const extra = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  let complete = false;
  const pending = refreshHomeStatistics(
    () => true,
    async () => {},
    vi.fn(),
    [extra],
  ).then(() => {
    complete = true;
  });
  for (let i = 0; i < 8; i++) await Promise.resolve();
  expect(extra).toHaveBeenCalledTimes(1);
  expect(complete).toBe(false);
  finish();
  await pending;
  expect(complete).toBe(true);
});

it("refreshes independent widgets after a failed report and waits for all widget outcomes", async () => {
  const read = vi.fn(),
    trophies = vi.fn(async () => {}),
    failed = vi.fn(async () => {
      throw Error("Weather offline");
    });
  await expect(
    refreshHomeStatistics(
      () => true,
      async () => {
        throw Error("Report pending");
      },
      read,
      [failed, trophies],
    ),
  ).rejects.toThrow("Report pending");
  expect(read).toHaveBeenCalledOnce();
  expect(trophies).toHaveBeenCalledOnce();
});

it("retires not-yet-dispatched widget refreshes if the current owner changes during the group", async () => {
  let current = true;
  const widget = vi.fn();
  await refreshHomeStatistics(
    () => current,
    async () => {},
    () => {
      current = false;
    },
    [widget],
  );
  expect(widget).not.toHaveBeenCalled();
});
