import { createEffect, createRoot, untrack } from "solid-js";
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
    void props.children;
    return undefined;
  },
}));
vi.mock("./CoverPlay", () => ({ CoverPlay: fixture.coverPlay }));
vi.mock("./Artwork", () => ({ Artwork: () => undefined }));
vi.mock("./ListenLaterButton", () => ({ ListenLaterButton: () => undefined }));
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
    principalReleaseCount: id === "guest" ? 0 : 1,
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
      return dispose;
    });
  let dispose = mount();
  try {
    await vi.waitFor(() => expect(visible).toHaveLength(3));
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

    dispose();
    visible.length = 0;
    register.mockClear();
    dispose = mount();
    await vi.waitFor(() => expect(visible).toHaveLength(3));
    notify(
      visible.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
      {} as IntersectionObserver,
    );
    await vi.waitFor(() => expect(register).toHaveBeenCalledTimes(2));
    expect(fixture.request).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
    vi.unstubAllGlobals();
  }
});
