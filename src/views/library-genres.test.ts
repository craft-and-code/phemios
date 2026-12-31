import { createEffect, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { AlbumGrid } from "../components/AlbumGrid";
import type { ChoiceChips } from "../components/ChoiceChips";
import type { Pagination } from "../components/Pagination";
import type { AccountSession, Snapshot } from "../library/server";
import type { Filters } from "../library/types";
import { LibraryPage } from "./LibraryPage";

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
  countryConnect: vi.fn(() => undefined),
  explorer: vi.fn(() => undefined),
  alert: vi.fn(),
  library: vi.fn(),
  grid: undefined as Parameters<typeof AlbumGrid>[0] | undefined,
  chips: undefined as Extract<Parameters<typeof ChoiceChips>[0], { choices: unknown }> | undefined,
  pages: undefined as Parameters<typeof Pagination>[0] | undefined,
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
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../platform/desktop", () => ({ requestAede: fixture.request }));
vi.mock("../library/album-listening", () => ({
  createAlbumListening: () => ({ completed: () => undefined, error: () => "" }),
}));
vi.mock("../library/tool-preferences", () => ({
  createToolPreferences: () => ({ value: () => ({}) }),
}));
vi.mock("../components/AlbumGrid", () => ({
  AlbumGrid: (value: typeof fixture.grid) => {
    fixture.grid = value;
  },
}));
vi.mock("../components/ChoiceChips", () => ({
  ChoiceChips: (value: typeof fixture.chips) => {
    fixture.chips = value;
  },
}));
vi.mock("../components/Pagination", () => ({
  Pagination: (value: typeof fixture.pages) => {
    fixture.pages = value;
  },
}));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/Feedback", () => ({
  Feedback: (props: { message?: string }) =>
    createEffect(() => {
      if (props.message) fixture.alert(props.message);
    }),
}));
vi.mock("../components/CountryExplorer", () => ({ CountryExplorer: fixture.explorer }));
vi.mock("../components/LibraryConnectionPrompt", () => ({
  LibraryConnectionPrompt: fixture.countryConnect,
}));

it.each([true, false])(
  "counts album editions in Genres from a cold indexed catalogue (genre capability %s)",
  async (capable) => {
    const owner: AccountSession = {
      server: "https://fixture.invalid",
      account: { id: "user", username: "listener", role: "user" },
    };
    const snapshot: Snapshot = {
      artists: [],
      albums: [],
      server: owner.server,
      accountId: owner.account.id,
      scannedAt: 1,
      catalogueOnDemand: { artists: 5, albums: 62, labels: 0, tracks: 62, revision: "9" },
    };
    const filters: Filters = {
      mode: "none",
      years: [1900, 2026],
      alphabet: [0, 26],
      query: "",
      includeUnknownYear: true,
    };
    const [selection, setSelection] = createSignal(filters);
    const count = vi.fn();
    fixture.library.mockReturnValue({
      albums: () => [],
      artists: () => [],
      publicSnapshot: (source: string) => (source === "server" ? snapshot : undefined),
      serverSession: () => owner,
      localSession: () => undefined,
      parental: { viewScope: () => "" },
      rememberCatalogue: vi.fn(),
      listeningCheckpoint: () => undefined,
      annotations: {},
    });
    fixture.request
      .mockReset()
      .mockImplementation(async (path: string, query: Record<string, string>) => {
        if (path === "/api/v1/status")
          return {
            capabilities: [
              "grouped_album_browse_v1",
              ...(capable ? ["catalogue_album_genres_v1"] : []),
            ],
          };
        const offset = Number(query.offset),
          limit = Number(query.limit);
        const page = { offset, limit, scanned_at: 1, catalog_revision: "9" };
        if (path === "/api/v1/presentation/facets")
          return { ...page, total: 2, items: [{ key: "Rock" }, { key: "Jazz" }] };
        if (path !== "/api/v1/presentation/albums") throw new Error(`Unexpected ${path}`);
        const total = query.genres === '["Jazz"]' ? 0 : query.genres ? 53 : 62;
        return {
          ...page,
          total,
          items: Array.from({ length: Math.min(limit, total - offset) }, (_, index) => ({
            reference: `release:fixture-${offset + index}`,
            artist: null,
            cover: true,
            tags: [],
            year: 2020,
            title: `Album ${offset + index}`,
          })),
        };
      });
    const dispose = createRoot((dispose) => {
      LibraryPage({
        section: "genres",
        compact: true,
        artistView: "discography",
        now: 0,
        get filters() {
          return selection();
        },
        setFilters: setSelection,
        reverse: false,
        coverPosition: {} as never,
        onDemandCount: count,
      });
      return dispose;
    });
    try {
      await vi.waitFor(() => expect(count).toHaveBeenLastCalledWith(62));
      expect(fixture.grid?.albums).toHaveLength(50);
      expect(fixture.grid?.visibleArtwork).toBe(true);
      await vi.waitFor(() => expect(fixture.chips?.choices).toHaveLength(2));
      expect(fixture.request).toHaveBeenCalledWith(
        "/api/v1/presentation/facets",
        expect.objectContaining({ kind: capable ? "album_genres" : "genres" }),
        "GET",
        null,
        "server",
        owner,
      );
      fixture.chips!.onSelect("Rock", false);
      if (!capable) {
        expect(count).toHaveBeenLastCalledWith(undefined);
        await vi.waitFor(() =>
          expect(
            fixture.request.mock.calls.filter(([path]) => path === "/api/v1/presentation/albums"),
          ).toHaveLength(1),
        );
        return;
      }
      await vi.waitFor(() => expect(count).toHaveBeenLastCalledWith(53));
      expect(fixture.request).toHaveBeenCalledWith(
        "/api/v1/presentation/albums",
        expect.objectContaining({ view: "genres", genres: '["Rock"]', offset: "0" }),
        "GET",
        null,
        "server",
        owner,
      );
      fixture.pages?.onOffset(50);
      await vi.waitFor(() => expect(fixture.grid?.albums).toHaveLength(3));
      expect(count).toHaveBeenLastCalledWith(53);
      fixture.chips!.onSelect(undefined, false);
      fixture.chips!.onSelect("Jazz", false);
      await vi.waitFor(() => expect(count).toHaveBeenLastCalledWith(0));
    } finally {
      dispose();
    }
  },
);

it("offers compilation contributors' genres from the offline catalogue without unrelated artists", () => {
  const [selection, setSelection] = createSignal<Filters>({
    mode: "none",
    years: [1900, 2026],
    alphabet: [0, 26],
    query: "",
    includeUnknownYear: true,
  });
  const artists = [
    {
      reference: "artist:band",
      name: "Band",
      genre: "Rock",
      country: null,
      biography: "",
      artwork: false,
    },
    {
      reference: "artist:guest",
      name: "Guest",
      genre: "Jazz",
      country: null,
      biography: "",
      artwork: false,
    },
    {
      reference: "artist:unrelated",
      name: "Unrelated",
      genre: "Ambient",
      country: null,
      biography: "",
      artwork: false,
    },
  ];
  const album = {
    reference: "release:compilation",
    artist: "artist:band",
    contributors: ["artist:guest"],
    title: "Compilation",
    compilation: true,
    year: 2000,
    tags: ["Rock", "Jazz"],
  };
  Object.assign(fixture, { chips: undefined, grid: undefined });
  fixture.request.mockClear();
  fixture.library.mockReturnValue({
    albums: () => [album],
    artists: () => artists,
    publicSnapshot: () => undefined,
    serverSession: () => undefined,
    localSession: () => undefined,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
    listeningCheckpoint: () => undefined,
    annotations: {},
  });
  const dispose = createRoot((dispose) => {
    LibraryPage({
      section: "genres",
      compact: true,
      artistView: "discography",
      now: 0,
      get filters() {
        return selection();
      },
      setFilters: setSelection,
      reverse: false,
      coverPosition: {} as never,
    });
    return dispose;
  });
  try {
    expect(fixture.chips?.choices.map((choice) => choice.id)).toEqual(["Rock", "Jazz"]);
    fixture.chips!.onSelect("Jazz", false);
    expect(fixture.grid?.albums).toEqual([album]);
    expect(fixture.request).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("shows connection guidance for Countries with a disconnected indexed catalogue", async () => {
  const snapshot: Snapshot = {
    artists: [],
    albums: [],
    server: "https://fixture.invalid",
    accountId: "user",
    scannedAt: 1,
    tracksOnDemand: true,
    catalogueOnDemand: { artists: 5, albums: 62, labels: 0, tracks: 62, revision: "9" },
  };
  fixture.request.mockClear();
  fixture.alert.mockClear();
  fixture.countryConnect.mockClear();
  fixture.explorer.mockClear();
  const [restoring, setRestoring] = createSignal(true);
  fixture.library.mockReturnValue({
    albums: () => [],
    artists: () => [],
    publicSnapshot: (source: string) => (source === "server" ? snapshot : undefined),
    serverSession: () => undefined,
    localSession: () => undefined,
    restoringSessions: restoring,
    busy: () => false,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
    listeningCheckpoint: () => undefined,
    annotations: {},
  });
  const dispose = createRoot((dispose) => {
    LibraryPage({
      section: "countries",
      compact: true,
      artistView: "discography",
      now: 0,
      filters: {
        mode: "none",
        years: [1900, 2026],
        alphabet: [0, 26],
        query: "",
        includeUnknownYear: true,
      },
      setFilters: vi.fn(),
      reverse: false,
      coverPosition: {} as never,
    });
    return dispose;
  });
  try {
    await Promise.resolve();
    expect(fixture.countryConnect).not.toHaveBeenCalled();
    setRestoring(false);
    expect(fixture.explorer).not.toHaveBeenCalled();
    expect(fixture.alert).not.toHaveBeenCalled();
    expect(fixture.countryConnect).toHaveBeenCalledOnce();
    expect(fixture.request).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});
