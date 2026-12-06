import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPersonalSelection } from "./personal-selection";
import type { Annotation } from "./server";
import type { PersonalTrackScope } from "./personal-tracks";
const annotation = (reference: string): Annotation => ({
  reference,
  loved: true,
  rating: 4,
  note: null,
  tags: [],
});
const page = (offset: number) => ({
  offset,
  limit: 50,
  total: 51,
  scanned_at: 7,
  items: Array.from({ length: Math.min(50, 51 - offset) }, (_, i) => ({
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
it("retains personal track paging across unchanged selection values and reordered metadata", async () => {
  for (const mode of ["ratings", "favourites"] as const) {
    const read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => page(offset));
    let dispose!: () => void;
    const host = createRoot((end) => {
      dispose = end;
      const [annotations, setAnnotations] = createSignal<Record<string, Annotation>>({
        "track:0": annotation("track:0"),
        "track:1": annotation("track:1"),
      });
      const owner = {
        server: "https://music.example",
        account: { id: "listener", username: "listener", role: "user" as const },
      };
      const rows = createPersonalSelection(
        {
          albums: () => [],
          artists: () => [],
          source: () => "server",
          session: () => owner,
          trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
          get annotations() {
            return annotations();
          },
        },
        {
          mode,
          kind: () => "tracks",
          query: () => "",
          minimum: () => 1,
          maximum: () => 5,
          reverse: () => false,
        },
        read,
      );
      return { rows, setAnnotations };
    });
    try {
      await settle();
      const identity = host.rows.identity();
      host.rows.tracks.setOffset(50);
      await settle();
      expect(host.rows.tracks.offset()).toBe(50);
      host.setAnnotations({
        "track:0": {
          ...annotation("track:0"),
          ...(mode === "ratings" ? { loved: false } : { rating: 5 }),
          note: "A private note unrelated to this selection",
        },
        "track:1": annotation("track:1"),
      });
      await settle();
      expect(host.rows.tracks.offset()).toBe(50);
      expect(read).toHaveBeenCalledTimes(2);
      host.setAnnotations({ "track:1": annotation("track:1"), "track:0": annotation("track:0") });
      await settle();
      expect(host.rows.tracks.offset()).toBe(50);
      expect(read).toHaveBeenCalledTimes(2);
      if (mode === "ratings") {
        host.setAnnotations({
          "track:0": { ...annotation("track:0"), rating: 5 },
          "track:1": annotation("track:1"),
        });
        await settle();
        expect(host.rows.tracks.offset()).toBe(50);
        expect(read).toHaveBeenCalledTimes(2);
      }
      host.setAnnotations({
        "track:1": annotation("track:1"),
        "track:0": { ...annotation("track:0"), loved: false, rating: null },
      });
      await settle();
      expect(host.rows.tracks.offset()).toBe(mode === "ratings" ? 50 : 0);
      expect(read).toHaveBeenCalledTimes(3);
      expect(host.rows.identity()).toBe(identity);
    } finally {
      dispose();
    }
  }
});

it.each(["ratings", "favourites"] as const)(
  "refreshes canonical %s after a first exclusion arrives outside an incomplete annotation cache",
  async (mode) => {
    const read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => page(offset));
    let dispose!: () => void;
    const host = createRoot((end) => {
      dispose = end;
      const [annotations, setAnnotations] = createSignal<Record<string, Annotation>>({});
      const owner = {
        server: "https://music.example",
        account: { id: "listener", username: "listener", role: "user" as const },
      };
      const rows = createPersonalSelection(
        {
          albums: () => [],
          artists: () => [],
          source: () => "server",
          session: () => owner,
          trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
          get annotations() {
            return annotations();
          },
        },
        {
          mode,
          kind: () => "tracks",
          query: () => "",
          minimum: () => 1,
          maximum: () => 5,
          reverse: () => false,
        },
        read,
      );
      return { rows, setAnnotations };
    });
    try {
      await settle();
      host.rows.tracks.setOffset(50);
      await settle();
      expect(host.rows.trackItems()[0]?.reference).toBe("track:50");
      read.mockImplementation(async (_scope, offset) => ({ ...page(offset), total: 0, items: [] }));
      host.setAnnotations({
        "track:50": { ...annotation("track:50"), loved: false, rating: null },
      });
      await settle();
      expect(host.rows.tracks.offset()).toBe(0);
      expect(host.rows.tracks.total()).toBe(0);
      expect(host.rows.trackItems()).toEqual([]);
      expect(read.mock.calls.map(([, offset]) => offset)).toEqual(
        mode === "ratings" ? [0, 50, 50, 0] : [0, 50, 0],
      );
    } finally {
      dispose();
    }
  },
);

it("keeps all loaded Notes windows until a membership edit has been revalidated", async () => {
  let edited = false;
  let release: (() => void) | undefined;
  const read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => {
    const references = Array.from({ length: 101 }, (_, index) => index).filter(
      (index) => !edited || index !== 70,
    );
    if (edited && offset === 50) await new Promise<void>((resolve) => (release = resolve));
    return {
      ...page(offset),
      total: references.length,
      items: references.slice(offset, offset + 50).map((index) => ({
        ...page(0).items[0],
        reference: `track:${index}`,
        title: `Track ${index}`,
      })),
    };
  });
  const view = createRoot((dispose) => {
    const [held, setHeld] = createSignal({ "track:70": annotation("track:70") });
    const owner = {
      server: "https://music.example",
      account: { id: "listener", username: "listener", role: "user" as const },
    };
    const rows = createPersonalSelection(
      {
        albums: () => [],
        artists: () => [],
        source: () => "server",
        session: () => owner,
        trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
        get annotations() {
          return held();
        },
      },
      {
        mode: "ratings",
        kind: () => "all",
        query: () => "",
        minimum: () => 1,
        maximum: () => 5,
        reverse: () => false,
        continuousTracks: () => true,
      },
      read,
    );
    return { rows, setHeld, dispose };
  });
  try {
    const { tracks } = view.rows;
    for (const count of [50, 100, 101]) {
      await vi.waitFor(() => expect(tracks.items()).toHaveLength(count));
      tracks.append();
    }
    edited = true;
    view.setHeld({ "track:70": { ...annotation("track:70"), rating: null } });
    await vi.waitFor(() => expect(release).toBeDefined());
    expect(tracks.items()).toHaveLength(101);
    expect(tracks.items()[100]?.reference).toBe("track:100");
    release?.();
    await vi.waitFor(() => expect(tracks.items()).toHaveLength(100));
    expect(tracks.items()[99]?.reference).toBe("track:100");
    expect(tracks.items().some((row) => row.reference === "track:70")).toBe(false);
    expect(read.mock.calls.map(([, offset]) => offset)).toEqual([0, 50, 100, 0, 50]);
  } finally {
    release?.();
    view.dispose();
  }
});

it("retires delayed Notes tracks when the query or entity filter changes", async () => {
  const pending: { resolve: (value: unknown) => void }[] = [];
  const host = createRoot((dispose) => {
    const [query, setQuery] = createSignal("");
    const [kind, setKind] = createSignal<import("./personal-items").PersonalKind>("all");
    const owner = {
      server: "https://music.example",
      account: { id: "listener", username: "listener", role: "user" as const },
    };
    const rows = createPersonalSelection(
      {
        albums: () => [],
        artists: () => [],
        source: () => "server",
        session: () => owner,
        trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
        annotations: {},
      },
      {
        mode: "ratings",
        kind,
        query,
        minimum: () => 1,
        maximum: () => 5,
        reverse: () => false,
        continuousTracks: () => kind() === "all",
      },
      () => new Promise((resolve) => pending.push({ resolve })),
    );
    return { dispose, rows, setQuery, setKind };
  });
  const answer = (reference: string) => ({
    ...page(0),
    total: 1,
    items: [{ ...page(0).items[0], reference }],
  });
  try {
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    const firstIdentity = host.rows.identity();
    host.setQuery("new");
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(host.rows.identity()).not.toBe(firstIdentity);
    pending[0]!.resolve(answer("track:retired-query"));
    await settle();
    expect(host.rows.trackItems()).toEqual([]);
    expect(host.rows.tracks.pending()).toBe(true);
    host.setKind("artists");
    pending[1]!.resolve(answer("track:retired-kind"));
    await settle();
    expect(host.rows.trackItems()).toEqual([]);
    expect(host.rows.tracks.pending()).toBe(false);
    host.setKind("all");
    await vi.waitFor(() => expect(pending).toHaveLength(3));
    pending[2]!.resolve(answer("track:current"));
    await settle();
    expect(host.rows.trackItems().map((row) => row.reference)).toEqual(["track:current"]);
    expect(host.rows.tracks.pending()).toBe(false);
  } finally {
    host.dispose();
  }
});
