export type AlbumVideo = {
  id: string;
  selection_key?: string;
  name: string;
  bytes: number;
  duration_ms: number | null;
  mime?: string;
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
      (typeof row.mime === "string" && /^video\/[a-z0-9.-]{1,40}$/.test(row.mime)))
  );
}
