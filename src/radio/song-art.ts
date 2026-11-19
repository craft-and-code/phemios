import type { RadioTrack } from "./now-playing";

/** Unstructured ICY often supplies a single artist - title line. Station slogans stay unmatched. */
export function radioSongQuery(track?: RadioTrack) {
  if (!track) return;
  const split = track.artist ? [track.artist, track.title] : track.title.split(/\s+[-–—]\s+/u);
  if (split.length !== 2 || split.some((part) => !part.trim() || part.length > 200)) return;
  return { artist: split[0]!.trim(), title: split[1]!.trim(), album: track.album?.trim() ?? "" };
}
