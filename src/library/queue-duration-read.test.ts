import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { albumTrackDetails } from "./album-tracks";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
import { createQueueDurationRead } from "./queue-duration-read";
import type { Album } from "./types";
import type { Snapshot } from "./server";

vi.mock("./album-tracks", () => ({ albumTrackDetails: vi.fn() }));

it("loads each legacy edition from its own library, totals repeats and reuses results across reorder", async () => {
  const local = diagnosticOwner("local");
  const remote = diagnosticOwner("server");
  const album = {
    reference: "release:@phemios/local/album",
    title: "Album",
    artist: null,
    year: null,
    compilation: false,
    tags: [],
  } satisfies Album;
  const track = { reference: "track:@phemios/local/one", album };
  const oldRemoteTrack = {
    reference: "track:one",
    album: { ...album, reference: "release:album" },
  };
  const unknown = { reference: "track:unknown", album: null, durationMs: null };
  const cache: Snapshot = {
    albums: [],
    artists: [],
    server: "https://localhost:8787",
    accountId: local.account.id,
    scannedAt: 1,
    tracksOnDemand: true,
  };
  const albums = vi.mocked(albumTrackDetails).mockImplementation(async (reference) => ({
    tracks: [
      {
        reference: reference === album.reference ? track.reference : oldRemoteTrack.reference,
        duration_ms: reference === album.reference ? 10000 : 25000,
        title: "Exemple",
        analyses: [],
        disc_no: 1,
        track_no: 1,
        album_position: 1,
        analysis_available: false,
        spectrum_available: false,
      },
    ],
    storage: undefined,
  }));
  const [records, setRecords] = createSignal([track, oldRemoteTrack, track, unknown]);
  const [remoteOwner, setRemoteOwner] = createSignal<typeof remote | undefined>(remote);
  const { read, dispose } = createRoot((dispose) => ({
    dispose,
    read: createQueueDurationRead(
      records,
      () => cache,
      (source) => (source === "local" ? local : remoteOwner()),
    ),
  }));
  try {
    await vi.waitFor(() => expect(read.total()).toEqual({ milliseconds: 45000, unknown: 1 }));
    expect(read.durationMs(track.reference)).toBe(10000);
    expect(read.durationMs(oldRemoteTrack.reference)).toBe(25000);
    expect(albums).toHaveBeenCalledTimes(2);
    expect(albums).toHaveBeenCalledWith(album.reference, expect.objectContaining({ owner: local }));
    expect(albums).toHaveBeenCalledWith(
      oldRemoteTrack.album.reference,
      expect.objectContaining({ owner: remote }),
    );
    setRecords((rows) => [...rows].reverse());
    expect(read.total()).toEqual({ milliseconds: 45000, unknown: 1 });
    expect(albums).toHaveBeenCalledTimes(2);
    setRemoteOwner(undefined);
    expect(read.total()).toEqual({ milliseconds: 20000, unknown: 2 });
  } finally {
    dispose();
  }
});
