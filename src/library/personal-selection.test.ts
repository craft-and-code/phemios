import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPersonalSelection } from "./personal-selection";
import { createViewSession } from "../navigation/view-session";
import type { AccountSession, Annotation } from "./server";
import type { Album, Artist } from "./types";
import type { PersonalTrackScope } from "./personal-tracks";
const owner: AccountSession = {
  server: "https://music.example",
  account: { id: "listener", username: "listener", role: "user" },
};
const artist = (reference: string): Artist => ({
  reference,
  name: reference,
  genre: "Jazz",
  country: null,
  biography: "",
  artwork: false,
});
const album = (reference: string, artist: string): Album => ({
  reference,
  artist,
  title: reference,
  year: 2000,
  compilation: false,
  tags: [],
});
const annotation = (reference: string): Annotation => ({
  reference,
  loved: true,
  rating: null,
  note: null,
  tags: [],
});
const page = (offset = 0, total = 1) => ({
  offset,
  limit: 50,
  total,
  scanned_at: 7,
  items: Array.from({ length: Math.min(50, Math.max(0, total - offset)) }, (_, i) => ({
    reference: `track:${offset + i}`,
    title: `Track ${offset + i}`,
    release: null,
    album_title: null,
    disc_no: null,
    track_no: null,
    album_position: null,
    spectrum_available: false,
    analysis_available: false,
    duration_ms: null,
    analyses: [],
  })),
});
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
it("combines direct favourite identities and a private track-only query", async () => {
  let dispose!: () => void;
  const read = vi.fn(async (_scope: PersonalTrackScope, _offset: number) => page());
  const rows = createRoot((end) => {
    dispose = end;
    const controls = createViewSession();
    return createPersonalSelection(
      {
        source: () => "server",
        session: () => owner,
        trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
        artists: () => [artist("artist:a"), artist("artist:b"), artist("artist:@phemios/local/a")],
        albums: () => [
          {
            ...album("release:a", "artist:a"),
            audioFormats: [{ container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 16 }],
          },
          {
            ...album("release:b", "artist:b"),
            audioFormats: [{ container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 16 }],
          },
        ],
        annotations: {
          "artist:a": annotation("artist:a"),
          "release:b": annotation("release:b"),
          "artist:@phemios/local/a": annotation("artist:@phemios/local/a"),
        },
      },
      {
        mode: "favourites",
        query: () => "",
        kind: controls.control("favouritesKind")[0],
        minimum: () => 1,
        maximum: () => 5,
        reverse: () => false,
      },
      read,
    );
  });
  try {
    await settle();
    expect(rows.artists().map((row) => row.reference)).toEqual(["artist:a"]);
    expect(rows.albumItems().map((row) => row.reference)).toEqual(["release:b"]);
    expect(rows.trackItems().map((row) => row.reference)).toEqual(["track:0"]);
    expect(rows.albumItems()[0]?.audioFormat).toBe("FLAC · 44,1 kHz / 16 bits");
    expect(rows.count()).toBe(3);
    expect(read.mock.calls[0]?.[0].sort).toBe("annotation_created");
    expect(read.mock.calls[0]?.[0].expression).toBe("track.loved:true");
    expect(read.mock.calls[0]?.[0].owner).toBe(owner);
    expect(read.mock.calls[0]?.[0].source).toBe("server");
  } finally {
    dispose();
  }
});
it("keeps a favourite track page during unrelated view/rating changes and refreshes when its heart changes", async () => {
  let dispose!: () => void;
  let total = 51;
  const read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => page(offset, total));
  const host = createRoot((end) => {
    dispose = end;
    const controls = createViewSession(),
      [annotations, setAnnotations] = createSignal<Record<string, Annotation>>({
        "track:0": annotation("track:0"),
      });
    controls.control("favouritesKind")[1]("tracks");
    const rows = createPersonalSelection(
      {
        source: () => "server",
        session: () => owner,
        trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
        artists: () => [],
        albums: () => [],
        get annotations() {
          return annotations();
        },
      },
      {
        mode: "favourites",
        query: () => "",
        kind: controls.control("favouritesKind")[0],
        minimum: controls.control("ratedMinimum")[0],
        maximum: controls.control("ratedMaximum")[0],
        reverse: controls.control("favouritesReverse")[0],
        order: controls.control("favouritesSort")[0],
      },
      read,
    );
    return { rows, controls, setAnnotations };
  });
  try {
    await settle();
    host.rows.tracks.setOffset(50);
    await settle();
    expect(host.rows.tracks.offset()).toBe(50);
    host.controls.control("ratedMinimum")[1](4);
    host.controls.control("ratedKind")[1]("artists");
    host.controls.control("playbackQueue")[1](true);
    host.setAnnotations({ "track:0": { ...annotation("track:0"), rating: 5 } });
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(host.rows.tracks.offset()).toBe(50);
    total = 49;
    host.setAnnotations({ "track:0": { ...annotation("track:0"), loved: false } });
    await settle();
    expect(read).toHaveBeenCalledTimes(3);
    expect(host.rows.tracks.offset()).toBe(0);
    expect(host.rows.trackItems()).toHaveLength(49);
    total = 51;
    host.controls.control("favouritesSort")[1]("alphabetical");
    await settle();
    host.rows.tracks.setOffset(50);
    await settle();
    expect(read.mock.lastCall?.[0].sort).toBe("title");
    expect(read.mock.lastCall?.[1]).toBe(50);
    host.controls.control("favouritesReverse")[1](true);
    await settle();
    expect(read.mock.lastCall?.[0].sort).toBe("title-");
    expect(read.mock.lastCall?.[1]).toBe(0);
  } finally {
    dispose();
  }
});

it("uses both sort modes and directions in Notes and Favourites including All", async () => {
  for (const mode of ["ratings", "favourites"] as const) {
    let dispose!: () => void;
    const host = createRoot((end) => {
      dispose = end;
      const [order, setOrder] = createSignal<import("./personal-sort").PersonalSortMode>("added"),
        [reverse, setReverse] = createSignal(false);
      const values = Object.fromEntries(
        ["artist:a", "artist:z", "release:a", "release:z"].map((ref) => [
          ref,
          { ...annotation(ref), rating: 4, created_at: ref.endsWith(":a") ? 40 : 20 },
        ]),
      );
      const rows = createPersonalSelection(
        {
          source: () => "server",
          session: () => owner,
          trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
          artists: () => [artist("artist:a"), artist("artist:z")],
          albums: () => [album("release:a", "artist:a"), album("release:z", "artist:z")],
          annotations: values,
        },
        {
          mode,
          kind: () => "all",
          reverse,
          order,
          query: () => "",
          minimum: () => 1,
          maximum: () => 5,
        },
        async () => page(),
      );
      return { rows, setOrder, setReverse };
    });
    try {
      await settle();
      const titles = () => [
        ...host.rows.artists().map((row) => row.reference),
        ...host.rows.albumItems().map((row) => row.reference),
      ];
      expect(titles()).toEqual(["artist:z", "artist:a", "release:z", "release:a"]);
      host.setReverse(true);
      expect(titles()).toEqual(["artist:a", "artist:z", "release:a", "release:z"]);
      host.setOrder("alphabetical");
      expect(titles()).toEqual(["artist:z", "artist:a", "release:z", "release:a"]);
      host.setReverse(false);
      expect(titles()).toEqual(["artist:a", "artist:z", "release:a", "release:z"]);
    } finally {
      dispose();
    }
  }
});
