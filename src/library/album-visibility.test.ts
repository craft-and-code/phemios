import { beforeEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import {
  readPlaybackReference,
  supportsAlbumVisibility,
  supportsAlbumVisibilityQuery,
} from "./album-visibility";
import { parseAnnotation } from "./annotation-loading";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner = (): AccountSession => ({
  server: "https://example.invalid",
  account: { id: "alice", username: "alice", role: "user" },
});
beforeEach(() => {
  vi.mocked(requestAede).mockReset();
});
it("resolves album omissions and explicit track exceptions in Aède under the captured owner", async () => {
  const session = owner();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["album_track_visibility"] })
    .mockResolvedValue({ items: [] });
  await readPlaybackReference("release:album", session, () => true, "track:one");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album", track: "track:one" },
    "GET",
    null,
    "server",
    session,
  );
  await supportsAlbumVisibility("track:two", session);
  expect(requestAede).toHaveBeenCalledTimes(2);
});
it("does not resolve a selection after a login is retired while capabilities are pending", async () => {
  let finish!: (value: unknown) => void,
    current = true;
  vi.mocked(requestAede).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = readPlaybackReference("release:album", owner(), () => current);
  current = false;
  finish({ capabilities: ["album_track_visibility"] });
  expect(await pending).toBeUndefined();
  expect(requestAede).toHaveBeenCalledOnce();
});
it("keeps older advertised APIs and retries capability failures without silently bypassing omissions", async () => {
  const old = owner();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: [] })
    .mockResolvedValueOnce({ items: [] });
  await readPlaybackReference("release:album", old);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/v1/presentation/playback",
    { ref: "release:album" },
    "GET",
    null,
    "server",
    old,
  );
  const fresh = owner();
  vi.mocked(requestAede).mockRejectedValueOnce(Error("offline"));
  await expect(readPlaybackReference("release:album", fresh)).rejects.toThrow("offline");
  vi.mocked(requestAede).mockResolvedValueOnce({ capabilities: ["album_track_visibility"] });
  expect(await supportsAlbumVisibility("release:album", fresh)).toBe(true);
});
it("preserves track-only boolean omissions and rejects malformed private values", () => {
  const row = { reference: "track:one", loved: false, rating: null, note: null, tags: [] };
  expect(parseAnnotation({ ...row, album_hidden: true }).album_hidden).toBe(true);
  expect(parseAnnotation(row).album_hidden).toBeUndefined();
  for (const album_hidden of [null, 1, "true"])
    expect(() => parseAnnotation({ ...row, album_hidden })).toThrow();
  expect(() => parseAnnotation({ ...row, reference: "release:one", album_hidden: true })).toThrow();
});

it("requires the dedicated private query capability, scoped to the selected source", async () => {
  const session = owner();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["album_track_visibility"] });
  expect(await supportsAlbumVisibilityQuery("local", session)).toBe(false);
  expect(requestAede).toHaveBeenCalledWith("/api/v1/status", {}, "GET", null, "local", session);
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["album_track_visibility_query"] });
  expect(await supportsAlbumVisibilityQuery("server", session)).toBe(true);
});

it("admits an exact disc selector only through the advertised private Aede contract", async () => {
  const session = owner();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["album_track_visibility", "album_disc_playback"] })
    .mockResolvedValue({ items: [] });
  await readPlaybackReference("release:album", session, () => true, "track:two", 2);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album", track: "track:two", disc: "2" },
    "GET",
    null,
    "server",
    session,
  );
  await readPlaybackReference("release:album", session, () => true, undefined, null);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album", disc: "0" },
    "GET",
    null,
    "server",
    session,
  );
  const old = owner();
  vi.mocked(requestAede).mockResolvedValue({ capabilities: ["album_track_visibility"] });
  await expect(
    readPlaybackReference("release:album", old, () => true, undefined, 2),
  ).rejects.toThrow(/redémarr/);
});

it("requests the shared preferred edition only for implicit whole-album playback", async () => {
  const session = owner();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({
      capabilities: ["album_track_visibility", "preferred_album_editions", "album_disc_playback"],
    })
    .mockResolvedValue({ items: [] });
  await readPlaybackReference("release:album", session);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album", preferred: "true" },
    "GET",
    null,
    "server",
    session,
  );
  await readPlaybackReference("release:album", session, () => true, undefined, undefined, false);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album" },
    "GET",
    null,
    "server",
    session,
  );
  await readPlaybackReference("release:album", session, () => true, "track:one");
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album", track: "track:one" },
    "GET",
    null,
    "server",
    session,
  );
  await readPlaybackReference("release:album", session, () => true, undefined, 2);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/presentation/playback",
    { ref: "release:album", disc: "2" },
    "GET",
    null,
    "server",
    session,
  );
});
