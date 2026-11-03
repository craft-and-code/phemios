import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createExcludedAlbumTracks } from "./excluded-album-tracks";
import type { AccountSession, Annotation } from "./server";
import type { PersonalTrackScope } from "./personal-tracks";
const owner = (): AccountSession => ({
  server: "https://music.example",
  account: { id: "listener", username: "listener", role: "user" },
});
const page = (offset = 0, total = 1, reference = "track:first") => ({
  offset,
  limit: 50,
  total,
  scanned_at: 7,
  items: Array.from({ length: Math.min(50, Math.max(0, total - offset)) }, (_, i) => ({
    reference: i ? `track:${offset + i}` : reference,
    title: "Excluded track",
    release: "release:album",
    album_title: "Album",
    disc_no: 1,
    track_no: 1,
    album_position: 1,
    duration_ms: null,
    analysis_available: false,
    spectrum_available: false,
  })),
});
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
it("uses the canonical hidden-track query even with an empty annotation cache", async () => {
  let dispose!: () => void;
  const session = owner(),
    read = vi.fn(async (_scope: PersonalTrackScope, _offset: number) => page());
  const rows = createRoot((end) => {
    dispose = end;
    return createExcludedAlbumTracks(
      {
        source: () => "server",
        session: () => session,
        annotations: {},
        trackSources: () => [{ source: "server", identity: "fixture", scannedAt: 7 }],
      },
      read,
      async () => true,
    );
  });
  try {
    await settle();
    expect(rows.items()[0]?.reference).toBe("track:first");
    expect(read.mock.calls[0]?.[0]).toMatchObject({
      expression: "track.album_hidden:true",
      source: "server",
      owner: session,
    });
  } finally {
    dispose();
  }
});
it("refuses an older engine instead of rebuilding a partial list from annotations", async () => {
  let dispose!: () => void;
  const read = vi.fn();
  const rows = createRoot((end) => {
    dispose = end;
    return createExcludedAlbumTracks(
      { source: () => "server", session: owner, annotations: {}, trackSources: () => [] },
      read,
      async () => false,
    );
  });
  try {
    await settle();
    expect(read).not.toHaveBeenCalled();
    expect(rows.error()).toContain("Mettez à jour");
    expect(rows.items()).toEqual([]);
  } finally {
    dispose();
  }
});
it("retires a capability wait on account replacement, including the same account ID", async () => {
  let dispose!: () => void, finish!: (value: boolean) => void;
  const read = vi.fn(async () => page()),
    available = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((r) => {
            finish = r;
          }),
      )
      .mockResolvedValue(true);
  const host = createRoot((end) => {
    dispose = end;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner());
    const rows = createExcludedAlbumTracks(
      { source: () => "server", session, annotations: {}, trackSources: () => [] },
      read,
      available,
    );
    return { rows, setSession };
  });
  try {
    await settle();
    host.setSession(owner());
    await settle();
    expect(read).toHaveBeenCalledOnce();
    finish(true);
    await settle();
    expect(read).toHaveBeenCalledOnce();
    host.setSession(undefined);
    await settle();
    expect(host.rows.items()).toEqual([]);
  } finally {
    dispose();
  }
});
it("keeps paging for unrelated annotations and resets it when an omission changes", async () => {
  let dispose!: () => void;
  const value: Annotation = {
    reference: "track:first",
    album_hidden: true,
    loved: false,
    rating: null,
    note: null,
    tags: [],
  };
  const read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => page(offset, 51));
  const host = createRoot((end) => {
    dispose = end;
    const [annotations, setAnnotations] = createSignal<Record<string, Annotation>>({
        [value.reference]: value,
      }),
      session = owner();
    const rows = createExcludedAlbumTracks(
      {
        source: () => "server",
        session: () => session,
        get annotations() {
          return annotations();
        },
        trackSources: () => [],
      },
      read,
      async () => true,
    );
    return { rows, setAnnotations };
  });
  try {
    await settle();
    host.rows.setOffset(50);
    await settle();
    host.setAnnotations({ [value.reference]: { ...value, rating: 5 } });
    await settle();
    expect(host.rows.offset()).toBe(50);
    expect(read).toHaveBeenCalledTimes(2);
    host.setAnnotations({ [value.reference]: { ...value, album_hidden: false } });
    await settle();
    expect(host.rows.offset()).toBe(0);
    expect(read).toHaveBeenCalledTimes(3);
  } finally {
    dispose();
  }
});
it("rejects an excluded-track page belonging to another source", async () => {
  let dispose!: () => void;
  const session = owner();
  const rows = createRoot((end) => {
    dispose = end;
    return createExcludedAlbumTracks(
      { source: () => "server", session: () => session, annotations: {}, trackSources: () => [] },
      async () => page(0, 1, "track:@phemios/local/foreign"),
      async () => true,
    );
  });
  try {
    await settle();
    expect(rows.items()).toEqual([]);
    expect(rows.error()).not.toBe("");
  } finally {
    dispose();
  }
});

it("invalidates a hidden query when a previously uncached false annotation is published elsewhere", async () => {
  let dispose!: () => void;
  const read = vi.fn(async () => page()),
    session = owner();
  const host = createRoot((end) => {
    dispose = end;
    const [annotations, setAnnotations] = createSignal<Record<string, Annotation>>({});
    const rows = createExcludedAlbumTracks(
      {
        source: () => "server",
        session: () => session,
        get annotations() {
          return annotations();
        },
        trackSources: () => [],
      },
      read,
      async () => true,
    );
    return { rows, setAnnotations };
  });
  try {
    await settle();
    host.setAnnotations({
      "track:first": {
        reference: "track:first",
        album_hidden: false,
        loved: false,
        rating: null,
        note: null,
        tags: [],
      },
    });
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});

it("keeps the selected page when only another source's catalogue refreshes", async () => {
  let dispose!: () => void;
  const session = owner(),
    read = vi.fn(async (_scope: PersonalTrackScope, offset: number) => page(offset, 51));
  const host = createRoot((end) => {
    dispose = end;
    const [trackSources, setTrackSources] = createSignal<import("./combined-tracks").TrackSource[]>(
      [
        { source: "server", identity: "selected", scannedAt: 7 },
        { source: "local", identity: "other", scannedAt: 1 },
      ],
    );
    const rows = createExcludedAlbumTracks(
      { source: () => "server", session: () => session, annotations: {}, trackSources },
      read,
      async () => true,
    );
    return { rows, setTrackSources };
  });
  try {
    await settle();
    host.rows.setOffset(50);
    await settle();
    host.setTrackSources([
      { source: "server", identity: "selected", scannedAt: 7 },
      { source: "local", identity: "new-other", scannedAt: 2 },
    ]);
    await settle();
    expect(host.rows.offset()).toBe(50);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});
