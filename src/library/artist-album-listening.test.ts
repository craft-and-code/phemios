import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createArtistAlbumListening, recentAlbumVisits } from "./artist-album-listening";
import type { AccountSession } from "./server";

const request = vi.hoisted(() => vi.fn());
vi.mock("../platform/desktop", () => ({ requestAede: request }));

const track = "track:/music/one.flac",
  release = "release:example";
const recent = {
  total: 3,
  offset: 0,
  limit: 200,
  items: [{ track }, { track }, { track: "track:/music/removed.flac" }],
  tracks: [{ track, release }],
};
afterEach(() => {
  request.mockReset();
});

it("counts repeated recent visits, while omitting removed tracks and foreign projections", () => {
  expect([...recentAlbumVisits(recent, "server")]).toEqual([[release, 2]]);
  expect([...recentAlbumVisits({ total: 0, items: [] }, "server")]).toEqual([]);
  expect(() => recentAlbumVisits({ ...recent, tracks: undefined }, "server")).toThrow();
  expect(() =>
    recentAlbumVisits({ ...recent, tracks: [...recent.tracks, ...recent.tracks] }, "server"),
  ).toThrow();
  expect(() => recentAlbumVisits(recent, "local")).toThrow();
  expect(() => recentAlbumVisits({ ...recent, limit: 50 }, "server")).toThrow();
});

it("loads history only for the listening order and retires answers from a previous account", async () => {
  const owner = { account: { id: "first" } } as AccountSession,
    replacement = { account: { id: "second" } } as AccountSession;
  let delayed!: (page: unknown) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => (delayed = resolve)));
  request.mockResolvedValueOnce({ total: 0, items: [] });
  const view = createRoot((dispose) => {
    const [enabled, setEnabled] = createSignal(false);
    const [current, setOwner] = createSignal(owner);
    const history = createArtistAlbumListening({
      enabled,
      session: (source) => (source === "server" ? current() : undefined),
      policy: () => "",
      checkpoint: () => undefined,
    });
    return { dispose, history, setEnabled, setOwner };
  });
  try {
    expect(request).not.toHaveBeenCalled();
    expect(view.history.visits(release)).toBeUndefined();
    view.setEnabled(true);
    expect(request).toHaveBeenCalledWith(
      "/api/me/v1/history",
      { offset: "0", limit: "200" },
      "GET",
      null,
      "server",
      owner,
    );
    view.setOwner(replacement);
    await vi.waitFor(() => expect(view.history.visits(release)).toBe(0));
    delayed(recent);
    await Promise.resolve();
    expect(view.history.visits(release)).toBe(0);
    expect(view.history.visits("release:@phemios/local/example")).toBeUndefined();
    view.setEnabled(false);
    expect(view.history.visits(release)).toBeUndefined();
  } finally {
    view.dispose();
  }
});
