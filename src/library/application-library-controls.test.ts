import { afterEach, expect, it, vi } from "vitest";
import { applicationFixture } from "./application-test-fixtures";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  requestAede: vi.fn(),
  readPodcastFeed: vi.fn(),
  searchRadio: vi.fn(),
}));
let dispose = () => {};
afterEach(() => {
  dispose();
  vi.clearAllMocks();
});
function setup() {
  const test = applicationFixture();
  dispose = test.dispose;
  return test;
}
it("lists stable occurrences and removes only the requested duplicate", async () => {
  const test = setup();
  expect((await test.run({ type: "queue", operation: "list" })).total).toBe(2);
  await test.run({ type: "queue", operation: "remove", occurrence: 9 });
  expect(test.player.removeOccurrence).toHaveBeenCalledExactlyOnceWith(9);
  await expect(test.run({ type: "queue", operation: "play", occurrence: 0 })).rejects.toThrow(
    "Unknown queue",
  );
});
it("appends admitted exact selections and refuses false actor acknowledgements", async () => {
  const test = setup();
  await test.run({ type: "queue", operation: "append", reference: "release:example" });
  expect(test.player.appendReference).toHaveBeenCalledWith("release:@phemios/local/example");
  await expect(
    test.run({ type: "queue", operation: "append", reference: "release:@phemios/server/foreign" }),
  ).rejects.toThrow();
  test.player.clearQueue.mockResolvedValue(false);
  await expect(test.run({ type: "queue", operation: "clear" })).rejects.toThrow("refused");
});
it("takes a private collection from search to the live queue and its own favourite endpoint", async () => {
  const test = setup(),
    id = `collection-${"a".repeat(64)}`,
    reference = `collection:${id}`;
  const summary = {
    id,
    name: "Evening",
    kind: "manual",
    expression: "",
    can_restore_rule: true,
    revision: "b".repeat(32),
    member_count: 1,
  };
  vi.mocked(requestAede).mockImplementation(async (path, _query, method) => {
    if (path === "/api/v1/status") return { capabilities: ["global_search_v1"] };
    if (path === "/api/me/v1/global-search")
      return {
        q: "Evening",
        scanned_at: 1,
        catalog_revision: "fixture",
        kind: "collections",
        groups: {
          collections: {
            offset: 0,
            limit: 20,
            total: 1,
            items: [{ id, title: "Evening", detail: "", release: null }],
          },
        },
      };
    if (path === "/api/me/v1/collection")
      return method === "PATCH" ? { ...summary, favourite: true } : summary;
    if (path === "/api/me/v1/search")
      return {
        offset: 0,
        limit: 50,
        scanned_at: 1,
        total: 1,
        items: [
          {
            reference: "track:@phemios/local/one",
            title: "One",
            release: null,
            album_title: null,
            disc_no: 1,
            track_no: 1,
            album_position: 1,
            duration_ms: 5000,
            analysis_available: false,
            spectrum_available: false,
          },
        ],
      };
    throw Error("Unexpected request");
  });
  const reply = await test.run({ type: "search", kind: "collections", query: "Evening" });
  expect(reply).toMatchObject({
    items: [{ reference, route: `#/collections?source=local&id=${id}` }],
  });
  await expect(test.run({ type: "queue", operation: "append", reference })).resolves.toMatchObject({
    appended: 2,
  });
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/search",
    { collection_id: id, revision: summary.revision, offset: "0", limit: "50" },
    "GET",
    null,
    "local",
    test.owner,
  );
  await test.run({ type: "annotation", reference, loved: true });
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { id },
    "PATCH",
    { favourite: true },
    "local",
    test.owner,
  );
  expect(test.library.updateAnnotation).not.toHaveBeenCalled();
  await expect(test.run({ type: "annotation", reference, rating: 5 })).rejects.toThrow("favourite");
  await expect(
    test.run({
      type: "queue",
      operation: "append",
      reference: `collection:@phemios/server/${id}`,
    }),
  ).rejects.toThrow();
});
it("routes volume and validated seek to the existing actor without restarting playback", async () => {
  const test = setup();
  await test.run({ type: "volume", value: 0.25 });
  await test.run({ type: "seek", position_ms: 60000 });
  expect(test.player.volume).toHaveBeenCalledWith(0.25);
  expect(test.player.seek).toHaveBeenCalledWith(60000);
  await expect(test.run({ type: "seek", position_ms: 130000 })).rejects.toThrow("duration");
  await expect(test.run({ type: "volume", value: NaN })).rejects.toThrow("Volume");
});
it("writes only the requested annotation fields for the captured account and publishes its confirmed result", async () => {
  const test = setup(),
    reference = "release:@phemios/local/example";
  const annotation = { reference, loved: true, rating: 4, note: "Kept", tags: ["Saved"] };
  vi.mocked(requestAede).mockResolvedValue({ reference, annotation });
  await test.run({ type: "annotation", reference: "release:example", loved: true });
  expect(requestAede).toHaveBeenCalledExactlyOnceWith(
    "/api/me/v1/annotation",
    { ref: reference },
    "PUT",
    { loved: true },
    "local",
    test.owner,
  );
  expect(test.library.updateAnnotation).toHaveBeenCalledWith(reference, annotation);
});
it("does not publish a late annotation after the account has retired", async () => {
  const test = setup();
  let finish!: (value: unknown) => void;
  vi.mocked(requestAede).mockImplementationOnce(
    async () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = test.run({ type: "annotation", reference: "release:example", note: "Private" });
  await Promise.resolve();
  await Promise.resolve();
  test.retire();
  finish({ reference: "release:@phemios/local/example", annotation: null });
  await expect(pending).rejects.toThrow("changed");
  expect(test.library.updateAnnotation).not.toHaveBeenCalled();
});

it("reads inactivity preferences without writing and refuses preferences before account loading completes", async () => {
  const test = setup();
  expect(await test.run({ type: "preference", key: "session_idle_minutes" })).toEqual({
    key: "session_idle_minutes",
    value: 30,
  });
  expect(test.library.idleSession.setMinutes).not.toHaveBeenCalled();
  await test.run({ type: "preference", key: "session_idle_minutes", value: 60 });
  expect(test.library.idleSession.setMinutes).toHaveBeenCalledExactlyOnceWith(60);
  test.library.savedSettings.ready = () => false;
  await expect(test.run({ type: "preference", key: "appearance" })).rejects.toThrow("loading");
  expect(test.library.savedSettings.flush).not.toHaveBeenCalled();
});

it("searches the captured account in one command and returns reusable exact references with continuation", async () => {
  const test = setup();
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["global_search_v1"] }
      : {
          q: "Example",
          scanned_at: 1,
          catalog_revision: "fixture",
          kind: "albums",
          groups: {
            albums: {
              offset: 2,
              limit: 2,
              total: 5,
              items: [3, 4].map((n) => ({
                title: `Album ${n}`,
                detail: "Example",
                reference: `release:@phemios/local/example-${n}`,
                release: null,
              })),
            },
          },
        },
  );
  const reply = await test.run({
    type: "search",
    kind: "albums",
    query: "Example",
    offset: 2,
    limit: 2,
  });
  expect(reply).toMatchObject({
    source: "local",
    account: test.owner.account.id,
    total: 5,
    offset: 2,
    next_offset: 4,
    items: [{ reference: "release:example-3" }, { reference: "release:example-4" }],
  });
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/global-search",
    { q: "Example", kind: "albums", offset: "2", limit: "2" },
    "GET",
    null,
    "local",
    test.owner,
  );
});
it("refuses invalid, unavailable and retired catalogue searches", async () => {
  const test = setup();
  await expect(test.run({ type: "search", kind: "albums", query: " " })).rejects.toThrow();
  expect(requestAede).not.toHaveBeenCalled();
  vi.mocked(requestAede).mockRejectedValue(Error("offline"));
  await expect(test.run({ type: "search", kind: "albums", query: "Example" })).rejects.toThrow(
    "offline",
  );
  vi.mocked(requestAede).mockImplementation(async () => {
    test.retire();
    return { capabilities: ["global_search_v1"] };
  });
  await expect(test.run({ type: "search", kind: "albums", query: "Example" })).rejects.toThrow(
    "changed",
  );
});

it("continues at the first omitted result when long search rows shorten a page", async () => {
  const test = setup();
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path === "/api/v1/status"
      ? { capabilities: ["global_search_v1"] }
      : {
          q: "Example",
          kind: "albums",
          scanned_at: 1,
          catalog_revision: "fixture",
          groups: {
            albums: {
              offset: 2,
              limit: 2,
              total: 5,
              items: [3, 4].map((n) => ({
                title: "Long title ".repeat(600),
                detail: "",
                release: null,
                reference: `release:@phemios/local/${n}`,
              })),
            },
          },
        },
  );
  const result = await test.run({
    type: "search",
    kind: "albums",
    query: "Example",
    offset: 2,
    limit: 2,
  });
  expect(result.items).toHaveLength(1);
  expect(result).toMatchObject({
    source: "local",
    account: test.owner.account.id,
    offset: 2,
    total: 5,
    next_offset: 3,
  });
});

it.each(["video", "podcast"] as const)(
  "refuses out-of-range or unavailable %s seeks instead of confirming a clamped/no-op position",
  async (kind) => {
    const test = setup(),
      seek = vi.fn();
    let duration = 60,
      status = "playing";
    const actor = { duration: () => duration, status: () => status, seek };
    if (kind === "video")
      test.library.albumVideo = {
        ...actor,
        current: () => ({}),
      } as unknown as typeof test.library.albumVideo;
    else
      test.library.podcast = {
        ...actor,
        episode: () => ({ title: "Episode" }),
      } as unknown as typeof test.library.podcast;
    await expect(test.run({ type: "seek", position_ms: 61000 })).rejects.toThrow("duration");
    expect(seek).not.toHaveBeenCalled();
    duration = 0;
    await expect(test.run({ type: "seek", position_ms: 1000 })).rejects.toThrow("ready");
    duration = 60;
    status = "connecting";
    await expect(test.run({ type: "seek", position_ms: 1000 })).rejects.toThrow("ready");
    expect(seek).not.toHaveBeenCalled();
    status = "paused";
    expect(await test.run({ type: "seek", position_ms: 60000 })).toEqual({ position_ms: 60000 });
    expect(seek).toHaveBeenCalledExactlyOnceWith(60);
  },
);
