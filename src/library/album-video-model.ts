import type { AlbumVideoList } from "./album-video";
import type { PlayableSelection } from "./playback-selection";
import { referenceSource } from "./sources";
import type { Album } from "./types";

export type AlbumVideo = {
  id: string;
  selection_key?: string;
  name: string;
  bytes: number;
  duration_ms: number | null;
  mime?: string;
  /** The album's tracks are this film's chapters, so album playback must not repeat it. */
  listed_as_tracks?: boolean;
};

export function albumVideoTitle(video: AlbumVideo) {
  const stem = video.name.replace(/\.[a-z0-9]{2,6}$/i, "");
  return stem.replace(/^\s*\d{1,3}[ ._-]+(?=\S)/u, "") || stem;
}

/** Retained clip metadata has no path, URL or authority to bypass the album grant. */
export type QueuedVideo = {
  item: AlbumVideo;
  stream: boolean;
  compact: boolean;
  albumNumbered?: true;
};

export function isAlbumVideo(value: unknown): value is AlbumVideo {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<AlbumVideo>;
  return (
    typeof row.id === "string" &&
    /^[a-f0-9]{16}$/.test(row.id) &&
    (row.selection_key === undefined ||
      (typeof row.selection_key === "string" && /^[a-f0-9]{16}$/.test(row.selection_key))) &&
    typeof row.name === "string" &&
    row.name.length <= 4096 &&
    !/[/\\]/.test(row.name) &&
    /\.[a-z0-9]{2,6}$/i.test(row.name) &&
    typeof row.bytes === "number" &&
    Number.isSafeInteger(row.bytes) &&
    row.bytes > 0 &&
    (row.duration_ms === null ||
      (typeof row.duration_ms === "number" &&
        Number.isSafeInteger(row.duration_ms) &&
        row.duration_ms >= 0)) &&
    (row.mime === undefined ||
      (typeof row.mime === "string" && /^video\/[a-z0-9.-]{1,40}$/.test(row.mime))) &&
    (row.listed_as_tracks === undefined || typeof row.listed_as_tracks === "boolean")
  );
}

/** Clips that count towards the album program. A divided film is already counted by its chapters. */
export const albumVideoCount = (items: readonly AlbumVideo[]) =>
  items.filter((item) => !item.listed_as_tracks).length;

/** Whether album playback leaves this clip out. */
export const outsideAlbumRun = (item: AlbumVideo, excluded: readonly string[] | undefined) =>
  !!item.listed_as_tracks || !!excluded?.includes(item.selection_key ?? item.id);

/**
 * Number the original album program, retaining gaps for excluded clips.
 * An explicit choice of one clip bypasses every omission.
 */
export function albumVideoQueueRows(
  album: Album,
  list: AlbumVideoList,
  audioCount: number,
  artist: string,
  explicit = false,
): PlayableSelection[] {
  return list.items.flatMap((item, index) => {
    if (!explicit && outsideAlbumRun(item, list.excluded)) return [];
    return [
      {
        video: { item, stream: list.stream, compact: list.compact, albumNumbered: true },
        reference: `video:@phemios/${referenceSource(album.reference)}/${item.id}`,
        title: albumVideoTitle(item),
        artist,
        album,
        number: audioCount + index + 1,
        albumTotal: audioCount + albumVideoCount(list.items),
        durationMs: item.duration_ms,
      },
    ];
  });
}
