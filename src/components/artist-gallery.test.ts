import { createEffect, createRoot, createSignal, getOwner, runWithOwner, untrack } from "solid-js";
import { expect, it, vi } from "vitest";
import type { Artist } from "../library/types";
import { ArtistGallery } from "./ArtistGallery";

function element() {
  return {
    get firstChild() {
      return element();
    },
    classList: { toggle() {} },
    setAttribute() {},
    removeAttribute() {},
  };
}
const fixture = vi.hoisted(() => ({
  request: vi.fn(),
  library: vi.fn(),
  coverPlay: vi.fn(),
  card: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => element,
  effect: createEffect,
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
  classList: () => {},
  use: (callback: (node: unknown) => void, node: unknown) => untrack(() => callback(node)),
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../platform/desktop", () => ({ requestAede: fixture.request }));
vi.mock("./ArtistCard", () => ({
  ArtistCard: (props: { children?: unknown }) => {
    fixture.card(props);
    void props.children;
    return undefined;
  },
}));
vi.mock("./CoverPlay", () => ({ CoverPlay: fixture.coverPlay }));
vi.mock("./Artwork", () => ({ Artwork: () => undefined }));
vi.mock("./ListenLaterButton", () => ({ ListenLaterButton: () => undefined }));
vi.mock("./PersonalCoverAnnotation", () => ({ PersonalCoverAnnotation: () => undefined }));
vi.mock("./SourceBadge", () => ({ SourceBadge: () => undefined }));
vi.mock("./Feedback", () => ({ Feedback: () => undefined }));

it("promotes visible preview covers without re-registering albums of an already loaded card", async () => {
  const visible: Element[] = [];
  let notify!: IntersectionObserverCallback;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        notify = callback;
      }
      observe(element: Element) {
        visible.push(element);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  const owner = { server: "https://fixture.invalid", account: { id: "listener" } };
  const snapshot = { scannedAt: 1, catalogueOnDemand: { revision: "1" } };
  const register = vi.fn();
  const releaseArtwork = vi.fn();
  const priority = vi.fn(() => releaseArtwork);
  const artists: Artist[] = ["first", "second", "guest"].map((id) => ({
    reference: `artist:${id}`,
    name: id,
    biography: "",
    country: null,
    genre: "",
    artwork: false,
    ...(id !== "second" && { principalReleaseCount: id === "guest" ? 0 : 1 }),
    releaseRefs: id === "first" ? ["release:first", "release:appearance"] : [`release:${id}`],
    media: { portrait: false, background: false, banner: false, logo: false },
  }));
  fixture.library.mockReturnValue({
    albums: () => [],
    artists: () => artists,
    localSession: () => undefined,
    serverSession: () => owner,
    publicSnapshot: () => snapshot,
    parental: { viewScope: () => "" },
    image: () => undefined,
    annotations: {},
    rememberCatalogue: register,
    prioritizeVisibleArtwork: priority,
  });
  fixture.request.mockImplementation(async (_path, query: Record<string, string>) => ({
    scanned_at: 1,
    catalog_revision: "1",
    offset: Number(query.offset),
    limit: Number(query.limit),
    total: 1,
    items: [
      {
        reference: `release:${query.artist}`,
        artist: query.artist,
        title: query.artist,
        cover: true,
        year: 2000,
        tags: [],
      },
    ],
  }));
  const mount = () =>
    createRoot((dispose) => {
      ArtistGallery({ artists, view: "discography" });
      return { dispose, owner: getOwner() };
    });
  let mounted = mount();
  try {
    await vi.waitFor(() => expect(visible).toHaveLength(3));
    runWithOwner(mounted.owner, () => {
      expect(fixture.card.mock.calls.slice(-3).map(([props]) => props.albumCount)).toEqual([
        1, 1, 0,
      ]);
    });
    notify(
      visible.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
      {} as IntersectionObserver,
    );
    await vi.waitFor(() => expect(register.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(fixture.request.mock.calls.map(([, query]) => query.artist)).toEqual([
      "artist:first",
      "artist:second",
    ]);
    expect(register.mock.calls.map(([, , , albums]) => albums[0].reference)).toEqual([
      "release:artist:first",
      "release:artist:second",
    ]);
    expect(priority).toHaveBeenCalledWith("release:artist:first", ["cover"]);
    expect(priority).toHaveBeenCalledWith("release:artist:second", ["cover"]);
    for (const reference of ["release:artist:first", "release:artist:second"])
      expect(fixture.coverPlay).toHaveBeenCalledWith(
        expect.objectContaining({ reference, withFavourite: true }),
      );

    mounted.dispose();
    visible.length = 0;
    register.mockClear();
    mounted = mount();
    await vi.waitFor(() => expect(visible).toHaveLength(3));
    notify(
      visible.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
      {} as IntersectionObserver,
    );
    await vi.waitFor(() => expect(register).toHaveBeenCalledTimes(2));
    expect(fixture.request).toHaveBeenCalledTimes(2);
  } finally {
    mounted.dispose();
    vi.unstubAllGlobals();
  }
});

it.each(
  (["discography", "editorial"] as const).flatMap((view) =>
    [false, true].map((indexed) => ({ view, indexed })),
  ),
)(
  "keeps preferred editions unique in artist previews ($view, indexed=$indexed)",
  async ({ view, indexed }) => {
    const artist: Artist = {
      reference: "artist:band",
      name: "Band",
      biography: "",
      country: null,
      genre: "",
      artwork: false,
      media: { portrait: false, background: false, banner: false, logo: false },
    };
    const albums = ["original", "preferred"].map((name, index) => ({
      reference: `release:${name}`,
      title: name,
      artist: artist.reference,
      year: 1990 + index,
      compilation: false,
      tags: [],
      editionGroup: "same-album",
    }));
    const [separate, setSeparate] = createSignal(false);
    fixture.card.mockClear();
    fixture.coverPlay.mockClear();
    fixture.request.mockClear();
    fixture.request.mockImplementation(async (_path, query: Record<string, string>) => ({
      scanned_at: 1,
      catalog_revision: "1",
      offset: Number(query.offset),
      limit: Number(query.limit),
      total: albums.length,
      items: albums.map((album) => ({ ...album, edition_group: album.editionGroup })),
    }));
    const session = { server: "https://fixture.invalid", account: { id: "listener" } };
    const snapshot = { scannedAt: 1, catalogueOnDemand: { revision: "1" } };
    fixture.library.mockReturnValue({
      demo: !indexed,
      artists: () => [artist],
      albums: () => albums,
      publicSnapshot: () => (indexed ? snapshot : undefined),
      localSession: () => undefined,
      serverSession: () => (indexed ? session : undefined),
      sessionFor: () => (indexed ? session : undefined),
      rememberCatalogue: () => {},
      prioritizeVisibleArtwork: () => () => {},
      parental: { viewScope: () => "" },
      image: () => undefined,
      annotations: {
        "release:preferred": {
          reference: "release:preferred",
          preferred_edition: true,
          loved: false,
          rating: null,
          note: null,
          tags: [],
        },
      },
    });
    const dispose = createRoot((dispose) => {
      ArtistGallery({
        artists: [artist],
        view,
        get separateEditions() {
          return separate();
        },
      });
      return { dispose, owner: getOwner() };
    });
    try {
      await vi.waitFor(() =>
        runWithOwner(dispose.owner, () =>
          expect(fixture.card.mock.lastCall?.[0].albumCount).toBe(1),
        ),
      );
      runWithOwner(dispose.owner, () => {
        expect([
          ...new Set(
            fixture.coverPlay.mock.calls
              .filter(([props]) => props.reference.startsWith("release:"))
              .map(([props]) => props.reference),
          ),
        ]).toEqual(["release:preferred"]);
        fixture.coverPlay.mockClear();
        setSeparate(true);
        expect(fixture.card.mock.lastCall?.[0].albumCount).toBe(2);
        expect(
          fixture.coverPlay.mock.calls.some(([props]) => props.reference === "release:original"),
        ).toBe(true);
        expect(fixture.request).toHaveBeenCalledTimes(indexed ? 1 : 0);
      });
    } finally {
      dispose.dispose();
    }
  },
);
