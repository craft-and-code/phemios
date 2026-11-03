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
      host.setAnnotations({
        "track:1": annotation("track:1"),
        "track:0": { ...annotation("track:0"), loved: false, rating: null },
      });
      await settle();
      expect(host.rows.tracks.offset()).toBe(0);
      expect(read).toHaveBeenCalledTimes(3);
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
      expect(read).toHaveBeenCalledTimes(3);
    } finally {
      dispose();
    }
  },
);
