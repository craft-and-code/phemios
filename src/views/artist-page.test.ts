import { createComponent, createEffect, createMemo, createRoot, untrack } from "solid-js";
import { expect, it, vi } from "vitest";
import { createApplicationControls } from "../library/application-controls";
import type { Album, Artist } from "../library/types";
import { ArtistPage } from "./ArtistPage";

const fixture = vi.hoisted(() => ({ library: vi.fn(), grids: vi.fn(), separate: false }));
function element(): object {
  return {
    get firstChild() {
      return element();
    },
    get nextSibling() {
      return element();
    },
    classList: { toggle() {} },
    setAttribute() {},
    removeAttribute() {},
  };
}
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  createComponent,
  memo: createMemo,
  delegateEvents: () => {},
  template: () => element,
  effect: createEffect,
  insert: (_parent: unknown, value: unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
  classList: () => {},
  use: (callback: (node: unknown) => void, node: unknown) => untrack(() => callback(node)),
}));
vi.mock("../library/tool-preferences", () => ({
  createToolPreferences: () => ({
    value: () => ({
      artistEditionView: fixture.separate ? "separate" : "grouped",
      showMissingAlbums: true,
    }),
  }),
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../library/artist-report-export", () => ({
  createArtistReportExport: () => ({ available: () => false, identity: () => "fixture" }),
}));
vi.mock("./ArtistGallery", () => ({
  createArtistGallery: () => ({ canOpen: () => false, loading: () => false }),
}));
vi.mock("../components/ArtistOverview", () => ({ ArtistOverview: () => undefined }));
vi.mock("../components/ArtistHero", () => ({ ArtistHero: () => undefined }));
vi.mock("../components/MissingAlbumsStatus", () => ({ MissingAlbumsStatus: () => undefined }));
vi.mock("../components/AnnotationPanel", () => ({ AnnotationPanel: () => undefined }));
vi.mock("../components/ArtistContributionTracks", () => ({
  ArtistContributionTracks: () => undefined,
}));
vi.mock("../components/CatalogueEvidence", () => ({ CatalogueProvenance: () => undefined }));
vi.mock("../components/ArtistDiscographySection", () => ({
  ArtistDiscographySection: (props: { children: unknown }) => props.children,
}));
vi.mock("../components/PublicationSections", () => ({
  PublicationSections: (props: {
    albums: Album[];
    missing?: unknown[];
    children: (rows: Album[], missing: unknown[]) => unknown;
  }) => props.children(props.albums, props.missing ?? []),
}));
vi.mock("../components/ArtistContributions", () => ({
  ArtistContributions: (props: {
    concerts: Album[];
    participations: Album[];
    compilations: Album[];
    children: (rows: Album[]) => unknown;
  }) => {
    for (const rows of [props.concerts, props.participations, props.compilations])
      props.children(rows);
    return undefined;
  },
}));
vi.mock("../components/AlbumGrid", () => ({
  AlbumGrid: (props: { albums: readonly Album[]; withFavourite?: boolean }) => {
    fixture.grids(
      props.albums.map((row) => row.reference),
      props.withFavourite,
    );
    return undefined;
  },
}));

it.each([false, true])(
  "exposes album favourites throughout the artist page (compact=%s)",
  (compact) => {
    fixture.grids.mockClear();
    const artist: Artist = {
      reference: "artist:nacre",
      name: "Nacre",
      biography: "",
      country: null,
      genre: "",
      artwork: false,
    };
    const albums: Album[] = ["album", "live", "compilation", "guest"].map((kind) => ({
      reference: "release:" + kind,
      title: kind,
      year: 2026,
      cover: false,
      tags: [],
      artist: kind === "guest" ? "artist:other" : artist.reference,
      contributors: kind === "guest" ? [artist.reference] : [],
      releaseCategory: kind === "guest" ? "album" : (kind as "album" | "live" | "compilation"),
      compilation: kind === "compilation",
    }));
    fixture.library.mockReturnValue({
      demo: true,
      applicationControls: createApplicationControls(),
      albums: () => albums,
      artists: () => [artist],
      image: () => undefined,
      sessionFor: () => undefined,
      localSession: () => undefined,
      serverSession: () => undefined,
      publicSnapshot: () => undefined,
      annotations: {},
      missing: { rows: () => [] },
      parental: { viewScope: () => "", available: () => true },
      player: { current: () => undefined },
    });
    createRoot((dispose) => {
      try {
        ArtistPage({
          artist,
          compact,
          onGenres: () => {},
          onCountry: () => {},
          onRetainBiography: () => {},
          onBiographyNavigation: () => {},
          onBiographyGenre: () => {},
          onBiographyYear: () => {},
        });
        for (const album of albums) {
          const grid = fixture.grids.mock.calls.find(([rows]) => rows.includes(album.reference));
          expect(grid, album.title).toBeDefined();
          expect(grid?.[1], album.title).toBe(true);
        }
      } finally {
        dispose();
      }
    });
  },
);

it.each([false, true])(
  "uses the edition preference in the cached artist discography (separate=%s)",
  (separate) => {
    const artist: Artist = {
      reference: "artist:band",
      name: "Band",
      biography: "",
      country: null,
      genre: "",
      artwork: false,
    };
    const albums: Album[] = ["original", "preferred"].map((name) => ({
      reference: `release:${name}`,
      title: name,
      artist: artist.reference,
      year: 2000,
      compilation: false,
      tags: [],
      editionGroup: "same-album",
      releaseCategory: "album",
    }));
    fixture.separate = separate;
    fixture.grids.mockClear();
    fixture.library.mockReturnValue({
      demo: true,
      applicationControls: createApplicationControls(),
      albums: () => albums,
      artists: () => [artist],
      image: () => undefined,
      sessionFor: () => undefined,
      localSession: () => undefined,
      serverSession: () => undefined,
      publicSnapshot: () => undefined,
      missing: { rows: () => [] },
      annotations: { "release:preferred": { preferred_edition: true } },
      parental: { viewScope: () => "", available: () => true },
      player: { current: () => undefined },
    });
    createRoot((dispose) => {
      try {
        ArtistPage({
          artist,
          compact: true,
          onGenres: () => {},
          onCountry: () => {},
          onRetainBiography: () => {},
          onBiographyNavigation: () => {},
          onBiographyGenre: () => {},
          onBiographyYear: () => {},
        });
        const rows = fixture.grids.mock.calls.flatMap(([rows]) => rows);
        expect(rows).toEqual(separate ? albums.map((row) => row.reference) : ["release:preferred"]);
      } finally {
        fixture.separate = false;
        dispose();
      }
    });
  },
);
