import { createEffect, createRoot, createSignal, runWithOwner, getOwner } from "solid-js";
import { expect, it, vi } from "vitest";
import type { PersonalResultsProps } from "../components/PersonalResults";
import { PersonalSelectionPage } from "./PersonalSelectionPage";

import { createNavigation } from "../navigation/history";
import { navigationTestHost } from "../navigation/history-test-host";

const fixture = vi.hoisted(() => ({
  view: undefined as PersonalResultsProps | undefined,
  viewOwner: null as ReturnType<typeof getOwner>,
  artwork: vi.fn(),
  catalogueArtwork: vi.fn(),
  pageLoader: vi.fn(),
  coverAnnotation: vi.fn(),
  library: vi.fn(),
  selection: vi.fn(),
  collectionRows: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => ({
    classList: { toggle: () => {} },
    style: { setProperty: () => {} },
  }),
  setAttribute: () => {},
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../navigation/ViewSession", () => ({
  useViewSession: () => ({
    control: (name: string) => [() => (name.endsWith("Kind") ? "all" : false), () => {}],
  }),
}));
vi.mock("../library/personal-selection", () => ({ createPersonalSelection: fixture.selection }));
vi.mock("../library/album-visibility", () => ({ sourceCapabilities: async () => [] }));
vi.mock("../library/collection-card-actions", () => ({
  readFavouriteCollections: fixture.collectionRows,
}));
vi.mock("../components/PersonalResults", () => ({
  PersonalResults: (props: PersonalResultsProps) => {
    fixture.view = props;
    fixture.viewOwner = getOwner();
  },
}));
vi.mock("../components/CoverPlay", () => ({ CoverPlay: () => undefined }));
vi.mock("../components/PersonalCoverAnnotation", () => ({
  PersonalCoverAnnotation: fixture.coverAnnotation,
}));
vi.mock("../components/Artwork", () => ({ Artwork: fixture.artwork }));
vi.mock("../components/CatalogueArtwork", () => ({ CatalogueArtwork: fixture.catalogueArtwork }));
vi.mock("../components/PersonalFilters", () => ({ PersonalFilters: () => undefined }));
vi.mock("../components/AccountNotice", () => ({ AccountNotice: () => undefined }));
vi.mock("../components/CoverFlow", () => ({ CoverFlow: () => undefined }));
vi.mock("../components/PageLoader", () => ({ PageLoader: fixture.pageLoader }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/Icon", () => ({ Icon: () => undefined }));
vi.mock("../components/PersonalSortSelect", () => ({ PersonalSortSelect: () => undefined }));
vi.mock("../components/CatalogActions", () => ({ CatalogActions: () => undefined }));
vi.mock("../components/SelectionCollection", () => ({ SelectionCollection: () => undefined }));
vi.mock("../components/StickyHeader", () => ({
  StickyHeader: (props: { children: unknown }) => props.children,
}));

it.each(["ratings", "favourites"] as const)(
  "shows a %s track’s release cover before an album visit and promotes known album covers",
  (mode) => {
    fixture.catalogueArtwork.mockClear();
    fixture.artwork.mockClear();
    const album = { reference: "release:known", title: "Known album", cover: true };
    const track = { reference: "track:known", release: "release:unopened" };
    const item = {
      reference: track.reference,
      kind: "track",
      title: "First track",
      metadata: "",
    } as const;
    const current = () => undefined;
    const pending = () => false;
    fixture.library.mockReturnValue({
      session: () => ({}),
      restoringSessions: () => false,
      annotationStatus: () => ({ pending: false, error: "" }),
      source: () => "server",
      publicSnapshot: () => ({}),
      albums: () => [],
      image: current,
      imageError: current,
    });
    fixture.selection.mockReturnValue({
      identity: () => undefined,
      albums: () => [album],
      albumItems: () => [],
      artists: () => [],
      artistRows: () => [],
      trackItems: () => [item],
      includesTracks: () => true,
      count: () => 1,
      tracks: { items: () => [track], total: () => 1, pending, error: current },
      catalogueRows: {
        albums: { pending, error: current },
        artists: { pending, error: current },
        pending,
        error: current,
      },
    });
    const dispose = createRoot((end) => {
      PersonalSelectionPage({ mode, query: "" });
      return end;
    });
    try {
      runWithOwner(fixture.viewOwner, () => fixture.view!.artwork(item));
      expect(fixture.catalogueArtwork.mock.calls.at(-1)?.[0]).toMatchObject({
        reference: "release:unopened",
      });
      runWithOwner(fixture.viewOwner, () =>
        fixture.view!.artwork({
          reference: album.reference,
          kind: "album",
          title: album.title,
          metadata: "",
        }),
      );
      expect(fixture.artwork.mock.calls.at(-1)?.[0]).toMatchObject({ album, priority: true });
    } finally {
      dispose();
    }
  },
);

it("offers rating and favourite actions on artist, album and track cards", () => {
  for (const mode of ["ratings", "favourites"] as const) {
    fixture.coverAnnotation.mockClear();
    const current = () => undefined;
    const pending = () => false;
    fixture.library.mockReturnValue({
      session: () => ({}),
      restoringSessions: pending,
      annotationStatus: () => ({ pending: false, error: "" }),
      source: () => "server",
      publicSnapshot: current,
      albums: () => [],
    });
    fixture.selection.mockReturnValue({
      identity: () => undefined,
      albums: () => [],
      albumItems: () => [],
      artistRows: () => [],
      artists: () => [],
      trackItems: () => [],
      includesTracks: () => true,
      count: () => 0,
      tracks: { items: () => [], total: () => 0, pending, error: current },
      catalogueRows: { pending, error: current },
    });
    createRoot((dispose) => {
      try {
        PersonalSelectionPage({ mode, query: "" });
        for (const [kind, reference] of [
          ["artist", "artist:example"],
          ["album", "release:example"],
          ["track", "track:example"],
        ] as const) {
          runWithOwner(fixture.viewOwner, () =>
            fixture.view!.actions({ kind, reference, title: kind, metadata: "example" }),
          );
          expect(fixture.coverAnnotation.mock.calls.at(-1)?.[0]).toMatchObject({ mode, reference });
        }
        expect(fixture.coverAnnotation).toHaveBeenCalledTimes(3);
      } finally {
        dispose();
      }
    });
  }
});

it.each(["ratings", "favourites"] as const)(
  "leaves one shared loading indicator when catalogue and tracks are both pending in %s",
  (mode) => {
    fixture.pageLoader.mockClear();
    const empty = () => [];
    const error = () => "";
    const owner = {};
    const pending = () => true;
    fixture.library.mockReturnValue({
      session: () => owner,
      restoringSessions: () => false,
      annotationStatus: () => ({ pending: true, error: "" }),
      source: () => "server",
      publicSnapshot: () => undefined,
      albums: empty,
    });
    const group = { pending, error };
    fixture.selection.mockReturnValue({
      identity: () => undefined,
      albums: empty,
      albumItems: empty,
      artistRows: empty,
      artists: empty,
      trackItems: empty,
      count: () => 0,
      includesTracks: () => true,
      tracks: { items: empty, total: () => 0, pending, error },
      catalogueRows: { ...group, artists: group, albums: group },
    });
    const dispose = createRoot((end) => {
      PersonalSelectionPage({ mode, query: "" });
      return end;
    });
    try {
      expect(fixture.pageLoader).not.toHaveBeenCalled();
      expect(fixture.view).toMatchObject({ cataloguePending: true, tracksPending: true });
    } finally {
      dispose();
    }
  },
);

it("adds a favourite collection to navigation history with its source and the current scroll", async () => {
  const empty = () => [];
  const off = () => false;
  const error = () => "";
  const owner = {};
  const id = "collection-" + "a".repeat(64);
  fixture.collectionRows.mockResolvedValue({
    supported: true,
    rows: [{ id, name: "T", createdAt: 1 }],
  });
  fixture.library.mockReturnValue({
    session: () => owner,
    restoringSessions: off,
    annotationStatus: () => ({ pending: false, error: "" }),
    source: () => "server",
    publicSnapshot: () => undefined,
    albums: empty,
  });
  const group = { pending: off, error };
  fixture.selection.mockReturnValue({
    identity: () => undefined,
    albums: empty,
    albumItems: empty,
    artistRows: empty,
    artists: empty,
    trackItems: empty,
    count: () => 0,
    includesTracks: () => true,
    tracks: { items: empty, total: () => 0, pending: off, error },
    catalogueRows: { ...group, artists: group, albums: group },
  });
  const { host, setTop, top } = navigationTestHost("#/favourites");
  const { nav, dispose } = createRoot((dispose) => {
    const nav = createNavigation(host, () => "Collections");
    const props = { mode: "favourites" as const, query: "", onNavigate: nav.navigate };
    PersonalSelectionPage(props);
    return { nav, dispose };
  });
  try {
    await vi.waitFor(() => {
      expect(fixture.view?.collections?.rows[0]?.id).toBe(id);
    });
    setTop(300);
    fixture.view!.collections!.onOpen(id);
    expect(nav.route()).toMatchObject({ targetCollection: id, targetSource: "server" });
    nav.navigate("#/album/release%3Afixture");
    nav.goBack();
    expect(nav.route()).toMatchObject({ targetCollection: id, targetSource: "server" });
    nav.goBack();
    expect(nav.route()).toEqual({ kind: "section", section: "favourites" });
    expect(top()).toBe(300);
  } finally {
    dispose();
    fixture.collectionRows.mockReset();
  }
});

it("waits for the first Notes groups, retains refreshes and resets on selection replacement", async () => {
  const empty = () => [];
  const error = () => "";
  const off = () => false;
  const owner = {};
  const host = createRoot((dispose) => {
    const [identity, setIdentity] = createSignal({});
    const [catalogue, setCatalogue] = createSignal(true);
    const [tracks, setTracks] = createSignal(true);
    const [annotations, setAnnotations] = createSignal(false);
    fixture.library.mockReturnValue({
      session: () => owner,
      source: () => "server",
      albums: empty,
      publicSnapshot: () => undefined,
      restoringSessions: off,
      annotationStatus: () => ({ pending: annotations(), error: "" }),
    });
    fixture.selection.mockReturnValue({
      identity,
      albums: empty,
      albumItems: empty,
      artists: empty,
      artistRows: empty,
      trackItems: empty,
      count: () => 0,
      includesTracks: () => true,
      catalogueRows: { pending: catalogue, error },
      tracks: { pending: tracks, error, items: empty, total: () => 0 },
    });
    PersonalSelectionPage({ mode: "ratings", query: "" });
    return { dispose, setIdentity, setCatalogue, setTracks, setAnnotations };
  });
  try {
    await Promise.resolve();
    expect(fixture.view?.initialPending).toBe(true);
    host.setCatalogue(false);
    expect(fixture.view?.initialPending).toBe(true);
    host.setTracks(false);
    expect(fixture.view?.initialPending).toBe(false);
    host.setCatalogue(true);
    host.setTracks(true);
    expect(fixture.view?.initialPending).toBe(false);
    host.setIdentity({});
    expect(fixture.view?.initialPending).toBe(true);
    host.setCatalogue(false);
    host.setTracks(false);
    expect(fixture.view?.initialPending).toBe(false);
    host.setAnnotations(true);
    host.setIdentity({});
    expect(fixture.view?.initialPending).toBe(true);
    host.setAnnotations(false);
    expect(fixture.view?.initialPending).toBe(false);
  } finally {
    host.dispose();
  }
});
