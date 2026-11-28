import { radioQueueOccurrence } from "./playback-display";
import { expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import type { AccountSession } from "./server";
import {
  createPlaybackArtwork,
  observedPlaybackMode,
  playbackDisplay,
  playbackModeLabel,
  playbackStatusLabel,
} from "./playback-display";
import { playbackSelection, queueAdditionSelection } from "./playback-selection";
import { idlePlayback } from "./playback-state";
import type { PlaybackState } from "./playback-state";

const albums = ["first", "second"].map((id) => ({
  reference: `release:${id}`,
  title: id,
  artist: null,
  year: null,
  compilation: false,
  tags: [],
}));
const items = albums.map((album, index) => ({
  reference: `track:${index}`,
  title: `Track ${index}`,
  release: album.reference,
  number: index + 1,
  album_total: 2,
}));
const queue = playbackSelection({ items }, albums, []);

it("reuses the connecting status label for album preparation and ignores inactive phases", () => {
  expect(playbackStatusLabel({ ...idlePlayback, status: "connecting" }, true)).toBe(
    "Connexion du flux audio…",
  );
  expect(
    playbackStatusLabel(
      { ...idlePlayback, status: "connecting", preparation: "album_normalization" },
      true,
    ),
  ).toBe("Préparation du niveau sonore de l’album…");
  expect(
    playbackStatusLabel(
      { ...idlePlayback, status: "playing", preparation: "album_normalization" },
      true,
    ),
  ).toBe("Lecture");
  expect(playbackStatusLabel({ ...idlePlayback, preparation: "album_normalization" }, false)).toBe(
    "Choisissez un album ou une piste.",
  );
});

it("reports the actual playback transport and leaves missing evidence unknown", () => {
  expect(observedPlaybackMode({ policy: "without-effects", device: "" })).toBe("without-effects");
  expect(observedPlaybackMode({ policy: "dsp", device: "" })).toBe("dsp");
  expect(playbackModeLabel(observedPlaybackMode({ device: "@hqplayer" }))).toBe("HQPlayer");
  expect(observedPlaybackMode({ transport: "integer", device: "" })).toBe("bit-perfect");
  expect(observedPlaybackMode({ source: "cd", device: "" })).toBe("without-effects");
  expect(observedPlaybackMode({ source: "cd", policy: "dsp", device: "" })).toBe("dsp");
  expect(playbackModeLabel(observedPlaybackMode({ device: "" }))).toBe("Non renseigné");
});

it("shows the first appended album while leaving the idle playback identity empty", () => {
  expect(playbackDisplay(undefined, idlePlayback, queue)?.album).toBe(albums[0]);
  expect(idlePlayback.reference).toBe("");
  expect(idlePlayback.status).toBe("idle");
});

it("uses the album of an exact track addition with its original album position", () => {
  const selection = queueAdditionSelection({ items }, albums, [], "track:1");
  expect(playbackDisplay(undefined, idlePlayback, selection)?.album).toBe(albums[1]);
  expect(selection[0]).toMatchObject({ reference: "track:1", number: 2, albumTotal: 2 });
});

it("follows prepared occurrence order and releases the preview when the queue is emptied", () => {
  expect(playbackDisplay(undefined, idlePlayback, [...queue].reverse())?.album).toBe(albums[1]);
  expect(playbackDisplay(undefined, idlePlayback, queue.slice(1))?.album).toBe(albums[1]);
  expect(playbackDisplay(undefined, idlePlayback, [])).toBeUndefined();
});

it.each<PlaybackState["status"]>(["playing", "paused", "connecting", "ended", "error"])(
  "keeps the actual current cover in the %s state after another album is appended",
  (status) => {
    expect(playbackDisplay(queue[1], { status, reference: "track:1" }, queue)?.album).toBe(
      albums[1],
    );
    expect(playbackDisplay(undefined, { status, reference: "" }, queue)).toBeUndefined();
  },
);

it("retains a stopped track cover and never substitutes a prepared album for missing active metadata", () => {
  const state = { ...idlePlayback, reference: "track:1" };
  expect(playbackDisplay(queue[1], state, queue)?.album).toBe(albums[1]);
  expect(playbackDisplay(undefined, state, queue)).toBeUndefined();
  expect(playbackDisplay({ ...queue[1]!, album: null }, state, queue)?.album).toBeNull();
});

it("looks up the restored edition with a stale missing-cover hint once its source is ready", () => {
  const account: AccountSession = {
    server: "https://127.0.0.1:49002",
    account: { id: "alice", username: "alice", role: "user" },
  };
  const [owner, setOwner] = createSignal<AccountSession>();
  const [image, setImage] = createSignal<string>();
  const release = vi.fn();
  const prioritize = vi.fn(() => release);
  const album = { ...albums[1]!, reference: "release:@phemios/local/second", cover: false };
  const snapshot = {
    albums: [],
    artists: [],
    server: "https://127.0.0.1:49001",
    accountId: account.account.id,
    scannedAt: 1,
    catalogueOnDemand: { albums: 100, artists: 50, tracks: 1000, labels: 10, revision: "1" },
  };
  const [publication, synchronize] = createSignal(snapshot);
  const restored = { ...queue[1]!, album };
  const state = { ...idlePlayback, reference: restored.reference, position_ms: 5000 };
  const host = createRoot((dispose) => ({
    dispose,
    pending: createPlaybackArtwork(
      {
        demo: false,
        sessionFor: owner,
        publicSnapshot: publication,
        prioritizeHomeArtwork: prioritize,
        image,
        imageError: () => undefined,
      },
      () => playbackDisplay(restored, state, queue)?.album,
    ),
  }));
  try {
    expect(prioritize).not.toHaveBeenCalled();
    setOwner(account);
    expect(prioritize).not.toHaveBeenCalled();
    expect(host.pending()).toBe(true);
    synchronize({ ...snapshot, server: account.server });
    expect(prioritize).toHaveBeenCalledExactlyOnceWith(album.reference, "cover");
    expect(host.pending()).toBe(true);
    setImage("blob:restored-cover");
    expect(host.pending()).toBe(false);
    setOwner(undefined);
    expect(release).toHaveBeenCalledOnce();
  } finally {
    host.dispose();
  }
});

it("does not borrow a later album cover for a first queued track without an album", () => {
  const orphan = { ...queue[0]!, album: null };
  expect(playbackDisplay(undefined, idlePlayback, [orphan, ...queue])).toBe(orphan);
  expect(playbackDisplay(undefined, idlePlayback, [orphan, ...queue])?.album).toBeNull();
});

it("previews the first track title and artist together with its cover in edited order", () => {
  const first = { ...queue[0]!, title: "Opening track", artist: "First artist" };
  const second = { ...queue[1]!, title: "Other track", artist: "Second artist" };
  expect(playbackDisplay(undefined, idlePlayback, [first, second])).toMatchObject({
    title: "Opening track",
    artist: "First artist",
    album: albums[0],
  });
  expect(playbackDisplay(undefined, idlePlayback, [second, first])).toMatchObject({
    title: "Other track",
    artist: "Second artist",
    album: albums[1],
  });
});

it("keeps current track metadata authoritative after another album is added", () => {
  const current = { ...queue[1]!, title: "Current track", artist: "Current artist" };
  for (const status of ["playing", "paused"] as const)
    expect(playbackDisplay(current, { status, reference: current.reference }, queue)).toBe(current);
});

it("labels a restored stopped selection as ready to resume instead of asking for another album", async () => {
  const { playbackStatusLabel } = await import("./playback-display");
  expect(playbackStatusLabel({ ...idlePlayback, position_ms: 42000 }, true)).toBe(
    "Prêt à reprendre",
  );
  expect(playbackStatusLabel(idlePlayback, true)).toBe("Prêt à lire");
  expect(playbackStatusLabel(idlePlayback, false)).toBe("Choisissez un album ou une piste.");
});

it("identifies the live radio occurrence in a prepared queue and preserves the exact active duplicate", () => {
  const rows = [
    { index: 0, radio: undefined },
    { index: 2, radio: { uuid: "radio-one" } },
    { index: 5, radio: { uuid: "radio-one" } },
  ];
  expect(radioQueueOccurrence(rows, "radio-one", undefined)).toBe(2);
  expect(radioQueueOccurrence(rows, "radio-one", 5)).toBe(5);
  expect(radioQueueOccurrence(rows, "radio-two", undefined)).toBeUndefined();
  expect(radioQueueOccurrence(rows, "radio-one", 0)).toBeUndefined();
});
