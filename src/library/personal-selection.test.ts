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
  const [presentation, setPresentation] = createSignal({ continuous: true, coverSize: 150 });
  const read = vi.fn(async (_scope: PersonalTrackScope, _offset: number) => {
    const response = page();
    return {
      ...response,
      items: [
        {
          ...response.items[0],
          release: "release:b",
          album_title: "An edition",
          album: { reference: "release:b", track_count: 1, year: 2004 },
          audio_format: { container: "wav", codec: "pcm", sample_rate: 96000, bit_depth: 24 },
        },
      ],
    };
  });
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
        continuousTracks: () => presentation().continuous,
      },
      read,
    );
  });
  try {
    await settle();
    expect(rows.artists().map((row) => row.reference)).toEqual(["artist:a"]);
    expect(rows.albumItems().map((row) => row.reference)).toEqual(["release:b"]);
    expect(rows.trackItems().map((row) => row.reference)).toEqual(["track:0"]);
    expect(rows.albumItems()[0]?.audioFormat).toBe("2000 · FLAC · 44,1 kHz / 16 bits");
    expect(rows.trackItems()[0]).toMatchObject({
      audioFormat: "2004 · WAV · 96 kHz / 24 bits",
      metadata: "An edition",
    });
    expect(rows.count()).toBe(3);
    expect(read.mock.calls[0]?.[0].sort).toBe("annotation_created");
    expect(read.mock.calls[0]?.[0].expression).toBe("track.loved:true");
    expect(read.mock.calls[0]?.[0].owner).toBe(owner);
    expect(read.mock.calls[0]?.[0].source).toBe("server");
    const displayedTrack = rows.tracks.items()[0];
    setPresentation({ continuous: true, coverSize: 200 });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    expect(rows.tracks.items()[0]).toBe(displayedTrack);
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

it("retains one continuous track result in mixed All, with independent grouped paging", async () => {
  let release: (() => void) | undefined;
  const read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => {
    if (offset)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    return { ...page(offset, 51), tracks_revision: "1" };
  });
  const view = createRoot((dispose) => {
    const [continuousTracks, setContinuous] = createSignal(true);
    const selection = createPersonalSelection(
      {
        source: () => "server",
        session: () => owner,
        trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
        artists: () => [],
        albums: () => [],
        annotations: { "track:0": { ...annotation("track:0"), created_at: 10 } },
      },
      {
        mode: "favourites",
        kind: () => "all",
        reverse: () => false,
        query: () => "",
        minimum: () => 1,
        maximum: () => 5,
        continuousTracks,
      },
      read,
    );
    return { dispose, setContinuous, selection };
  });
  try {
    const { tracks, trackItems } = view.selection;
    await vi.waitFor(() => expect(tracks.items()).toHaveLength(50));
    expect(trackItems()[0]?.createdAt).toBe(10);
    tracks.append();
    tracks.append();
    await vi.waitFor(() => expect(release).toBeDefined());
    expect(tracks.items()).toHaveLength(50);
    expect(tracks.total()).toBe(51);
    expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 50]);
    release?.();
    await vi.waitFor(() => expect(tracks.items()).toHaveLength(51));
    expect(tracks.more()).toBe(false);
    expect(tracks.items()[0]?.reference).toBe("track:0");
    expect(tracks.items()[50]?.reference).toBe("track:50");
    view.setContinuous(false);
    await vi.waitFor(() => expect(tracks.items()).toHaveLength(50));
    expect(tracks.offset()).toBe(0);
    expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 50, 0]);
  } finally {
    release?.();
    view.dispose();
  }
});

it.each(["ratings", "favourites"] as const)(
  "includes a directly annotated label with the seven artist, album and track %s",
  async (mode) => {
    const host = createRoot((dispose) => {
      const [kind, setKind] = createSignal<import("./personal-items").PersonalKind>("all");
      const [query, setQuery] = createSignal("");
      const [minimum, setMinimum] = createSignal(1);
      const references = [
        "artist:one",
        "release:a",
        "release:b",
        "release:c",
        "track:0",
        "track:1",
        "track:2",
        "label:one",
      ];
      const [labelAnnotation, setLabelAnnotation] = createSignal({
        ...annotation("label:one"),
        rating: 4 as number | null,
        created_at: 10,
      });
      const annotations = {
        ...Object.fromEntries(
          references.map((reference) => [
            reference,
            { ...annotation(reference), rating: 4, created_at: 10 },
          ]),
        ),
        get ["label:one"]() {
          return labelAnnotation();
        },
      };
      const rows = createPersonalSelection(
        {
          albums: () => [
            album("release:a", "artist:one"),
            album("release:b", "artist:one"),
            album("release:c", "artist:one"),
          ],
          artists: () => [artist("artist:one")],
          source: () => "server",
          session: () => owner,
          trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
          publicSnapshot: () => ({
            artists: [],
            albums: [],
            server: owner.server,
            accountId: owner.account.id,
            scannedAt: 7,
            labels: [
              {
                reference: "label:one",
                name: "Émeraude",
                releases: [],
                releaseCount: 0,
                logo: true,
              },
            ],
          }),
          annotations,
        },
        { mode, kind, query, minimum, maximum: () => 5, reverse: () => false },
        async () => page(0, 3),
      );
      return {
        rows,
        dispose,
        setKind,
        setQuery,
        setMinimum,
        clearLabel: () => setLabelAnnotation((row) => ({ ...row, rating: null, loved: false })),
      };
    });
    try {
      await vi.waitFor(() => expect(host.rows.count()).toBe(8));
      host.setKind("labels");
      expect(host.rows.count()).toBe(1);
      expect(host.rows.labels()[0]).toMatchObject({
        reference: "label:one",
        kind: "label",
        title: "Émeraude",
        rating: mode === "ratings" ? 4 : undefined,
        logo: true,
      });
      host.setQuery("emeraude");
      expect(host.rows.count()).toBe(1);
      host.setQuery("different");
      expect(host.rows.count()).toBe(0);
      host.setQuery("");
      host.setMinimum(5);
      expect(host.rows.count()).toBe(mode === "ratings" ? 0 : 1);
      host.setMinimum(1);
      expect(host.rows.count()).toBe(1);
      host.clearLabel();
      expect(host.rows.count()).toBe(0);
    } finally {
      host.dispose();
    }
  },
);
