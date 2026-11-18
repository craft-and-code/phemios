import { createEffect, createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import { requestAede, syncAede } from "../platform/desktop";
import type { SourceId } from "./sources";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});
const settle = async () => {
  for (let i = 0; i < 24; i++) await Promise.resolve();
};
const snapshot = (source: SourceId) => ({
  server: "https://fixture.example",
  accountId: "fixture-admin",
  scannedAt: 1,
  artists: [],
  albums: [
    {
      reference: `release:@phemios/${source}/fixture`,
      title: `${source} album`,
      artist: null,
      year: 2000,
      compilation: false,
      tags: [],
      cover: true,
    },
  ],
});
it.each(["local", "server"] as const)(
  "preserves the other source's resident artwork when refreshing %s",
  async (source) => {
    const desktop = await import("../platform/desktop");
    const art = vi
      .spyOn(desktop, "artworkAede")
      .mockResolvedValue(new Uint8Array([137, 80, 78, 71]).buffer);
    vi.stubGlobal(
      "Image",
      class {
        src = "";
      },
    );
    vi.mocked(syncAede).mockImplementation(async (owner = "server") => snapshot(owner));
    const library = mountLibrary();
    await library.connect("https://fixture.example", "fixture-admin", "fixture");
    await library.enableLocal();
    await settle();
    const retained = source === "local" ? "server" : "local";
    const reference = `release:@phemios/${retained}/fixture`;
    const before = library.image(reference, "cover");
    expect(before).toBeTruthy();
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    art.mockClear();
    await library.sync(source);
    await settle();
    expect(library.image(reference, "cover")).toBe(before);
    expect(revoke).not.toHaveBeenCalledWith(before);
    expect(art.mock.calls.map(([ref]) => ref)).toEqual([`release:@phemios/${source}/fixture`]);
    expect(library.albums()).toHaveLength(2);
    expect(library.mediaErrors()).toBe(0);
  },
);

it.each(["local", "server"] as const)(
  "keeps the other source's pending image read when refreshing %s",
  async (source) => {
    const retained = source === "local" ? "server" : "local";
    const reference = `release:@phemios/${retained}/fixture`;
    let finish!: (bytes: ArrayBuffer) => void;
    const held = new Promise<ArrayBuffer>((resolve) => {
      finish = resolve;
    });
    const desktop = await import("../platform/desktop");
    const art = vi
      .spyOn(desktop, "artworkAede")
      .mockImplementation((ref) =>
        ref === reference ? held : Promise.resolve(new Uint8Array([137]).buffer),
      );
    vi.stubGlobal(
      "Image",
      class {
        src = "";
      },
    );
    vi.mocked(syncAede).mockImplementation(async (owner = "server") => snapshot(owner));
    const library = mountLibrary();
    await library.connect("https://fixture.example", "fixture-admin", "fixture");
    await library.enableLocal();
    await library.sync(source);
    await settle();
    expect(art.mock.calls.filter(([ref]) => ref === reference)).toHaveLength(1);
    finish(new Uint8Array([137, 80, 78, 71]).buffer);
    await settle();
    expect(library.image(reference, "cover")).toBeTruthy();
    expect(library.mediaProgress()).toEqual([2, 2]);
    expect(library.mediaErrors()).toBe(0);
  },
);

it.each(["local", "server"] as const)(
  "continues the other artwork queue when %s logs out during annotation loading",
  async (source) => {
    const page = { items: [], total: 0, offset: 0, limit: 200, scanned_at: 1 };
    vi.mocked(requestAede).mockImplementation(
      async (path, _query, _method, _body, _source, captured) =>
        path === "/api/auth/v1/session"
          ? { ...captured?.account, enabled: true }
          : path === "/api/v1/status"
            ? { capabilities: [] }
            : page,
    );
    const retained = source === "local" ? "server" : "local";
    const first = `release:@phemios/${retained}/fixture`;
    const second = `release:@phemios/${retained}/second`;
    const bytes = new Uint8Array([137, 80, 78, 71]).buffer;
    let finishImage!: (bytes: ArrayBuffer) => void;
    const held = new Promise<ArrayBuffer>((resolve) => {
      finishImage = resolve;
    });
    const art = vi.spyOn(await import("../platform/desktop"), "artworkAede");
    art.mockImplementation((ref) => (ref === first ? held : Promise.resolve(bytes)));
    vi.stubGlobal(
      "Image",
      class {
        src = "";
      },
    );
    vi.mocked(syncAede).mockImplementation(async (owner = "server") => {
      const value = snapshot(owner);
      return {
        ...value,
        albums:
          owner === retained
            ? [...value.albums, { ...value.albums[0]!, reference: second, title: "Second" }]
            : [],
      };
    });
    const library = mountLibrary();
    await library.connect("https://fixture.example", "fixture-admin", "fixture");
    await library.enableLocal();
    await settle();
    expect(art.mock.calls.map(([ref]) => ref)).toEqual([first]);
    let finishAnnotations!: (value: typeof page) => void;
    vi.mocked(requestAede).mockImplementation(
      async (path, _query, _method, _body, owner, captured) =>
        path === "/api/auth/v1/session"
          ? { ...captured?.account, enabled: true }
          : path === "/api/me/v1/annotations" && owner === source
            ? new Promise((resolve) => {
                finishAnnotations = resolve;
              })
            : page,
    );
    const pending = library.sync(source);
    try {
      await settle();
      expect(finishAnnotations).toBeTypeOf("function");
      if (source === "local") await library.disableLocal();
      else await library.disconnect();
      finishImage(bytes);
      await settle();
      expect(library.image(first, "cover")).toBeTruthy();
      expect(library.image(second, "cover")).toBeTruthy();
      expect(art.mock.calls.map(([ref]) => ref)).toEqual([first, second]);
      expect(library.mediaProgress()).toEqual([2, 2]);
    } finally {
      finishImage(bytes);
      finishAnnotations(page);
      await pending;
    }
  },
);

it.each(["local", "server"] as const)(
  "keeps the same source's displayed cover during a catalogue refresh and replaces it only when ready (%s)",
  async (source) => {
    const desktop = await import("../platform/desktop");
    const bytes = new Uint8Array([137, 80, 78, 71]).buffer;
    const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(bytes);
    vi.stubGlobal(
      "Image",
      class {
        src = "";
      },
    );
    vi.mocked(syncAede).mockImplementation(async (owner = "server") => snapshot(owner));
    vi.mocked(requestAede).mockImplementation(
      async (path, _query, _method, _body, _source, captured) =>
        path === "/api/auth/v1/session"
          ? { ...captured?.account, enabled: true }
          : path === "/api/v1/status"
            ? { capabilities: [] }
            : { items: [], total: 0, offset: 0, limit: 200, scanned_at: 1 },
    );
    const library = mountLibrary();
    if (source === "local") await library.enableLocal();
    else await library.connect("https://fixture.example", "fixture-admin", "fixture");
    await settle();
    const reference = `release:@phemios/${source}/fixture`,
      before = library.image(reference, "cover");
    expect(before).toBeTruthy();
    let finish!: (bytes: ArrayBuffer) => void;
    art.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    let decoded!: () => void;
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode() {
          return new Promise<void>((resolve) => {
            decoded = resolve;
          });
        }
      },
    );
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    try {
      await library.sync(source);
      await settle();
      expect(library.image(reference, "cover")).toBe(before);
      expect(revoke).not.toHaveBeenCalledWith(before);
      finish(bytes);
      await settle();
      expect(library.image(reference, "cover")).toBe(before);
      decoded();
      await settle();
      expect(library.image(reference, "cover")).toBeTruthy();
      expect(library.image(reference, "cover")).not.toBe(before);
      expect(revoke).toHaveBeenCalledWith(before);
      const refreshed = library.image(reference, "cover");
      vi.stubGlobal(
        "Image",
        class {
          src = "";
          async decode() {
            throw Error("Invalid replacement image");
          }
        },
      );
      await library.sync(source);
      await settle();
      expect(library.image(reference, "cover")).toBe(refreshed);
      expect(revoke).not.toHaveBeenCalledWith(refreshed);
      expect(library.imageError(reference, "cover")).toContain("Invalid replacement");
      art.mockClear();
      const absent = snapshot(source);
      absent.albums[0]!.cover = false;
      vi.mocked(syncAede).mockResolvedValueOnce(absent);
      await library.sync(source);
      await settle();
      expect(library.image(reference, "cover")).toBeUndefined();
      expect(revoke).toHaveBeenCalledWith(refreshed);
      expect(art).not.toHaveBeenCalled();
    } finally {
      finish?.(bytes);
      decoded?.();
    }
  },
);

it("keeps startup covers when the managed-local engine restores at a different loopback port", async () => {
  const desktop = await import("../platform/desktop");
  vi.spyOn(desktop, "isNative").mockReturnValue(true);
  const cached = { ...snapshot("local"), server: "https://127.0.0.1:49001" };
  const owner = {
    server: "https://127.0.0.1:49002",
    nativeSession: "restored-local",
    account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
  };
  vi.spyOn(desktop, "cachedAede").mockImplementation(async (source) =>
    source === "local" ? cached : null,
  );
  vi.mocked(desktop.restoreAedeSession).mockImplementation(async (source) =>
    source === "local" ? owner : undefined,
  );
  vi.mocked(requestAede).mockImplementation(
    async (path, _query, _method, _body, _source, captured) =>
      path === "/api/auth/v1/session"
        ? { ...captured?.account, enabled: true }
        : { items: [], total: 0, offset: 0, limit: 200, scanned_at: 1 },
  );
  vi.spyOn(desktop, "artworkAede").mockResolvedValue(new Uint8Array([137]).buffer);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  let finish!: (value: unknown) => void;
  vi.mocked(syncAede).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const library = mountLibrary();
  await settle();
  const reference = cached.albums[0]!.reference;
  const before = library.image(reference, "cover");
  expect(before).toBeTruthy();
  const displayed: (string | undefined)[] = [];
  const stop = createRoot((dispose) => {
    createEffect(() => displayed.push(library.image(reference, "cover")));
    return dispose;
  });
  try {
    finish({ ...cached, server: owner.server, scannedAt: 2 });
    await settle();
    expect(library.image(reference, "cover")).toBeTruthy();
    expect(displayed.every(Boolean)).toBe(true);
  } finally {
    stop();
  }
});

it("promotes only visible artist pictures before album thumbnails and reuses resident images", async () => {
  const desktop = await import("../platform/desktop");
  const bytes = new Uint8Array([137]).buffer;
  const primary = "artist:@phemios/local/visible";
  const offscreen = "artist:@phemios/local/offscreen";
  const thumbnail = "release:@phemios/local/fixture";
  const inFlight = "label:@phemios/local/fixture";
  let finish!: (value: ArrayBuffer) => void;
  const art = vi.spyOn(desktop, "artworkAede").mockImplementation((ref) =>
    ref === inFlight
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(bytes),
  );
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const artist = (reference: string) => ({
    reference,
    name: reference,
    genre: "",
    country: null,
    biography: "",
    media: { portrait: true, background: true },
  });
  vi.mocked(syncAede).mockResolvedValue({
    ...snapshot("local"),
    artists: [artist(offscreen), artist(primary)],
    labels: [{ reference: inFlight, name: "Label", release_count: 0, releases: [], logo: true }],
  });
  const library = mountLibrary();
  await library.enableLocal();
  await settle();
  expect(art.mock.calls).toEqual([[inFlight, "logo"]]);
  const hide = library.prioritizeVisibleArtwork(offscreen, ["portrait", "background"]);
  hide();
  const stopNearby = library.prioritizeVisibleArtwork(thumbnail, ["cover"], true);
  const stop = library.prioritizeVisibleArtwork(primary, ["background", "portrait"]);
  finish(bytes);
  await settle();
  await settle();
  expect(art.mock.calls).toEqual([
    [inFlight, "logo"],
    [primary, "background"],
    [primary, "portrait"],
    [thumbnail, "cover"],
    [offscreen, "portrait"],
    [offscreen, "background"],
  ]);
  const resident = library.image(primary, "background");
  expect(resident).toBeTruthy();
  stop();
  stopNearby();
  library.prioritizeVisibleArtwork(primary, ["background", "portrait"])();
  await library.warmImage(primary, "background");
  expect(library.image(primary, "background")).toBe(resident);
  expect(
    art.mock.calls.filter(([ref, kind]) => ref === primary && kind === "background"),
  ).toHaveLength(1);
});

it("counts an artist and album sharing the same cover as one background image", async () => {
  const desktop = await import("../platform/desktop");
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(new Uint8Array([137]).buffer);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const current = snapshot("local");
  const cover = current.albums[0]!.reference;
  vi.mocked(syncAede).mockResolvedValue({
    ...current,
    artists: [
      {
        reference: "artist:@phemios/local/fixture",
        name: "Artist",
        genre: "",
        country: null,
        biography: "",
        cover_release: cover,
      },
    ],
  });
  const library = mountLibrary();
  await library.enableLocal();
  await settle();
  expect(art.mock.calls).toEqual([[cover, "cover"]]);
  expect(library.mediaProgress()).toEqual([1, 1]);
});

it("waits for the current image before dispatching work for a replacement catalogue page", async () => {
  const desktop = await import("../platform/desktop");
  const bytes = new Uint8Array([137]).buffer;
  const old = "artist:@phemios/local/previous";
  const visible = "artist:@phemios/local/replacement";
  let finish!: (value: ArrayBuffer) => void;
  const art = vi
    .spyOn(desktop, "artworkAede")
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(bytes);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const empty = {
    ...snapshot("local"),
    albums: [],
    tracksOnDemand: true,
    catalogueOnDemand: { revision: "2", artists: 2, albums: 0, labels: 0, tracks: 0 },
  };
  vi.mocked(syncAede).mockResolvedValue(empty);
  const library = mountLibrary();
  await library.enableLocal();
  const held = library.publicSnapshot("local");
  if (!held) throw Error("The indexed fixture did not load.");
  const artist = (reference: string) => ({
    reference,
    name: reference,
    genre: "",
    country: null,
    biography: "",
    artwork: false,
    media: { portrait: true, background: true, banner: false },
  });
  library.rememberCatalogue("local", held, "artists", [artist(old)]);
  await settle();
  expect(art.mock.calls).toEqual([[old, "portrait"]]);
  library.rememberCatalogue("local", held, "artists", [artist(visible)]);
  const stop = library.prioritizeVisibleArtwork(visible, ["portrait", "background"]);
  await settle();
  expect(art.mock.calls).toEqual([[old, "portrait"]]);
  finish(bytes);
  await settle();
  await settle();
  expect(art.mock.calls.slice(1, 3)).toEqual([
    [visible, "portrait"],
    [visible, "background"],
  ]);
  expect(art.mock.calls.filter(([ref, kind]) => ref === old && kind === "portrait")).toHaveLength(
    1,
  );
  stop();
});

it("dispatches indexed artwork registered just after the previous queue completes", async () => {
  const desktop = await import("../platform/desktop");
  const bytes = new Uint8Array([137]).buffer;
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(bytes);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  vi.mocked(syncAede).mockResolvedValue(snapshot("local"));
  const library = mountLibrary();
  const label = "label:@phemios/local/after-queue";
  let remove: (() => void) | undefined;
  let registered = false;
  const cleanup = createRoot((dispose) => {
    createEffect(() => {
      const [done, total] = library.mediaProgress();
      if (registered || done === 0 || done !== total) return;
      registered = true;
      void Promise.resolve().then(
        () => (remove = library.prioritizeVisibleArtwork(label, ["logo"])),
      );
    });
    return dispose;
  });
  try {
    await library.enableLocal();
    await settle();
    expect(art.mock.calls).toEqual([
      [snapshot("local").albums[0]!.reference, "cover"],
      [label, "logo"],
    ]);
    expect(library.image(label, "logo")).toBeTruthy();
  } finally {
    remove?.();
    cleanup();
  }
});

it("warms a visible Home cover outside the loaded page before background art", async () => {
  const desktop = await import("../platform/desktop");
  const bytes = new Uint8Array([137]).buffer;
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(bytes);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  vi.mocked(syncAede).mockResolvedValue(snapshot("local"));
  const library = mountLibrary();
  const release = library.waitForHomeArtwork();
  await library.enableLocal();
  await settle();
  expect(art).not.toHaveBeenCalled();
  const cover = "release:@phemios/local/home-off-page";
  const remove = library.prioritizeHomeArtwork(cover, "cover");
  release();
  await settle();
  expect(art.mock.calls).toEqual([
    [cover, "cover"],
    [snapshot("local").albums[0]!.reference, "cover"],
  ]);
  expect(library.image(cover, "cover")).toBeTruthy();
  remove();
  const removeAgain = library.prioritizeHomeArtwork(cover, "cover");
  await settle();
  expect(art.mock.calls.filter(([id]) => id === cover)).toHaveLength(1);
  removeAgain();
});

it("loads visible Home artwork while background warming still waits for Home data", async () => {
  const desktop = await import("../platform/desktop");
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(new Uint8Array([137]).buffer);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  vi.mocked(syncAede).mockResolvedValue(snapshot("local"));
  const library = mountLibrary();
  const release = library.waitForHomeArtwork();
  await library.enableLocal();
  await settle();
  expect(art).not.toHaveBeenCalled();
  const cover = "release:@phemios/local/home-off-page";
  const remove = library.prioritizeHomeArtwork(cover, "cover");
  await settle();
  expect(art.mock.calls).toEqual([[cover, "cover"]]);
  expect(library.image(cover, "cover")).toBeTruthy();
  release();
  await settle();
  expect(art.mock.calls).toEqual([
    [cover, "cover"],
    [snapshot("local").albums[0]!.reference, "cover"],
  ]);
  remove();
});

it("reuses Home artwork outside SQLite pages until the catalogue version changes", async () => {
  const desktop = await import("../platform/desktop");
  const bytes = new Uint8Array([137]).buffer;
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(bytes);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const indexed = (revision: string) => ({
    ...snapshot("local"),
    albums: [],
    tracksOnDemand: true,
    catalogueOnDemand: { revision, albums: 1, artists: 0, labels: 0, tracks: 1 },
  });
  vi.mocked(syncAede).mockResolvedValue(indexed("1"));
  const library = mountLibrary();
  await library.enableLocal();
  const cover = "release:@phemios/local/home-off-page";
  const remove = library.prioritizeHomeArtwork(cover, "cover");
  await settle();
  const image = library.image(cover, "cover");
  expect(image).toBeTruthy();
  expect(art).toHaveBeenCalledTimes(1);
  await library.sync("local");
  await settle();
  expect(library.image(cover, "cover")).toBe(image);
  expect(art).toHaveBeenCalledTimes(1);

  vi.mocked(syncAede).mockResolvedValue(indexed("2"));
  art.mockRejectedValueOnce(Error("Artwork removed"));
  await library.sync("local");
  await settle();
  expect(library.image(cover, "cover")).toBeUndefined();
  expect(art).toHaveBeenCalledTimes(2);
  remove();
});

it("releases the initial artwork window when Home data is slow", async () => {
  const desktop = await import("../platform/desktop");
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(new Uint8Array([137]).buffer);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  vi.mocked(syncAede).mockResolvedValue(snapshot("local"));
  const library = mountLibrary();
  library.waitForHomeArtwork();
  await library.enableLocal();
  await vi.advanceTimersByTimeAsync(1499);
  expect(art).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(art).toHaveBeenCalledExactlyOnceWith(snapshot("local").albums[0]!.reference, "cover");
});

it("loads a visible indexed label logo absent from the snapshot and reuses the resident image", async () => {
  const desktop = await import("../platform/desktop");
  const logo = "label:@phemios/local/indexed";
  const art = vi.spyOn(desktop, "artworkAede").mockResolvedValue(new Uint8Array([137]).buffer);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  vi.mocked(syncAede).mockResolvedValue({
    ...snapshot("local"),
    artists: [],
    albums: [],
    tracksOnDemand: true,
    catalogueOnDemand: { revision: "7", artists: 0, albums: 0, labels: 1, tracks: 0 },
  });
  const library = mountLibrary();
  await library.enableLocal();
  await settle();
  expect(art).not.toHaveBeenCalled();
  const hide = library.prioritizeVisibleArtwork(logo, ["logo"]);
  await settle();
  const cached = library.image(logo, "logo");
  expect(cached).toBeTruthy();
  hide();
  const hideAgain = library.prioritizeVisibleArtwork(logo, ["logo"]);
  await settle();
  expect(library.image(logo, "logo")).toBe(cached);
  expect(art.mock.calls).toEqual([[logo, "logo"]]);
  hideAgain();
});
