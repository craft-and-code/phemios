import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import { requestAede, syncAede } from "../platform/desktop";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});
const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};
it("changes an already visible edition cover and restores its own artwork when the preference is cleared", async () => {
  vi.spyOn(await import("../platform/desktop"), "isNative").mockReturnValue(true);
  vi.spyOn(await import("../platform/desktop"), "cachedAede").mockResolvedValue(null);
  const a = "release:@phemios/server/a",
    b = "release:@phemios/server/b";
  let aliases = [{ reference: b, preferred: a }];
  const request = vi.mocked(requestAede),
    original = request.getMockImplementation()!;
  request.mockImplementation(async (...args) =>
    args[0] === "/api/v1/status"
      ? { capabilities: ["preferred_edition_covers_v1"] }
      : args[0] === "/api/me/v1/preferred-edition-covers"
        ? { items: aliases }
        : original(...args),
  );
  vi.mocked(syncAede).mockResolvedValue({
    server: "https://fixture.example",
    accountId: "fixture-admin",
    scannedAt: 1,
    artists: [],
    albums: [
      {
        reference: a,
        title: "Horizons",
        artist: null,
        year: 2000,
        compilation: false,
        tags: [],
        cover: true,
      },
    ],
  });
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const art = vi
    .spyOn(await import("../platform/desktop"), "artworkAede")
    .mockResolvedValue(new Uint8Array([137, 80, 78, 71]).buffer);
  const library = mountLibrary();
  await library.connect("https://fixture.example", "fixture-admin", "fixture");
  await settle();
  expect(request.mock.calls.map(([path]) => path)).toContain("/api/me/v1/preferred-edition-covers");
  library.prioritizeVisibleArtwork(b, ["cover"]);
  const originalCover = library.image(a, "cover");
  expect(originalCover).toBeTruthy();
  expect(library.image(b, "cover")).toBe(originalCover);
  aliases = [{ reference: a, preferred: b }];
  await library.refreshPreferredCovers("server");
  await settle();
  expect(library.image(a, "cover")).toBe(library.image(b, "cover"));
  expect(library.image(b, "cover")).toBeTruthy();
  expect(library.image(b, "cover")).not.toBe(originalCover);
  aliases = [];
  await library.refreshPreferredCovers("server");
  await settle();
  expect(library.image(a, "cover")).toBe(originalCover);
  expect(library.image(b, "cover")).toBeTruthy();
  expect(art.mock.calls.map(([ref]) => ref)).toContain(b);
});
it.each(["visible", "home"] as const)(
  "loads the %s edition after clearing a preference before that edition was cached",
  async (priority) => {
    vi.spyOn(await import("../platform/desktop"), "isNative").mockReturnValue(true);
    vi.spyOn(await import("../platform/desktop"), "cachedAede").mockResolvedValue(null);
    const a = "release:@phemios/server/a",
      b = "release:@phemios/server/b";
    let aliases = [{ reference: b, preferred: a }];
    const request = vi.mocked(requestAede),
      original = request.getMockImplementation()!;
    request.mockImplementation(async (...args) =>
      args[0] === "/api/v1/status"
        ? { capabilities: ["preferred_edition_covers_v1"] }
        : args[0] === "/api/me/v1/preferred-edition-covers"
          ? { items: aliases }
          : original(...args),
    );
    vi.mocked(syncAede).mockResolvedValue({
      server: "https://fixture.example",
      accountId: "fixture-admin",
      scannedAt: 1,
      artists: [],
      albums: [
        {
          reference: a,
          title: "Horizons",
          artist: null,
          year: 2000,
          compilation: false,
          tags: [],
          cover: true,
        },
      ],
    });
    vi.stubGlobal(
      "Image",
      class {
        src = "";
      },
    );
    vi.spyOn(await import("../platform/desktop"), "artworkAede").mockResolvedValue(
      new Uint8Array([137, 80, 78, 71]).buffer,
    );
    const library = mountLibrary();
    await library.connect("https://fixture.example", "fixture-admin", "fixture");
    await settle();
    expect(request.mock.calls.map(([path]) => path)).toContain(
      "/api/me/v1/preferred-edition-covers",
    );
    if (priority === "home") library.prioritizeHomeArtwork(b, "cover");
    else library.prioritizeVisibleArtwork(b, ["cover"]);
    const preferredCover = library.image(b, "cover");
    expect(preferredCover).toBeTruthy();
    aliases = [];
    await library.refreshPreferredCovers("server");
    await settle();
    expect(library.image(b, "cover")).toBeTruthy();
    expect(library.image(b, "cover")).not.toBe(preferredCover);
  },
);
