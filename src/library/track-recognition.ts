import { quoteQuery } from "./advanced-search";
import { searchEngines, type SearchOwner } from "./global-search";
import { sourceLabel } from "./sources";

// Release gate until a signed Phémios build can access the Shazam catalog.
export const songRecognitionEnabled = false;

export type RecognizedTrack = {
  status: "match";
  title: string;
  artist: string | null;
  isrc: string | null;
  appleMusic: string | null;
  artwork: string | null;
};

export type RecognitionError =
  | "recognition_busy"
  | "recognition_unavailable"
  | "microphone_unavailable"
  | "permission_denied"
  | "service_error";
export type RecognitionReply =
  RecognizedTrack | { status: RecognitionError | "no_match" | "cancelled" };

export type MatchedAlbum = { reference: string; label: string };
export type RecognitionState =
  | { kind: "idle" | "listening" | "no_match" }
  | { kind: "error"; error: RecognitionError }
  | { kind: "result"; track: RecognizedTrack; albums?: MatchedAlbum[]; incomplete?: boolean };

export const recognizedAlbumHref = (reference: string) =>
  "#/album/" + encodeURIComponent(reference);

function exactTrackQuery(track: RecognizedTrack) {
  const title = track.title.trim();
  const artist = track.artist?.trim();
  if (!title || !artist || [title, artist].some((v) => v.length > 256 || /\p{Cc}/u.test(v))) return;
  const name = quoteQuery(artist);
  return (
    "aede:title:=" + quoteQuery(title) + " (mainartist:=" + name + " OR albumartist:=" + name + ")"
  );
}

export function recognitionURL(
  raw: string | null,
  allowedHost: (host: string) => boolean,
): string | undefined {
  if (!raw) return;
  try {
    const url = new URL(raw);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      allowedHost(url.hostname)
    )
      return url.href;
  } catch {
    return;
  }
}

/** Search the admitted Aède sources, first for a known recording ID, then for exact names. */
export async function findRecognizedAlbums(
  track: RecognizedTrack,
  owners: readonly SearchOwner[],
  request: Parameters<typeof searchEngines>[1],
  current: () => boolean,
) {
  const isrc = track.isrc?.replaceAll("-", "").trim().toUpperCase();
  const titleQuery = exactTrackQuery(track);
  const rows = await Promise.all(
    owners.map(async (owner) => {
      const limit = 50;
      const search = (kind: "recordings" | "tracks", query: string) =>
        searchEngines({ query, kind, owners: [owner], offset: 0, limit }, request, current);
      let recordingSearchIncomplete = false;
      if (isrc && /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(isrc)) {
        const result = await search("recordings", isrc);
        const page = result.sources[0]?.groups.recordings;
        const albums = page?.items.flatMap((item) =>
          item.release && item.detail.toUpperCase() === isrc
            ? [{ reference: item.release, label: sourceLabel(owner.source) }]
            : [],
        );
        if (page && albums?.length) return { albums, incomplete: page.total > limit };
        recordingSearchIncomplete = !page || page.total > limit;
      }
      if (!titleQuery || !current()) return { albums: [], incomplete: recordingSearchIncomplete };
      const result = await search("tracks", titleQuery);
      const page = result.sources[0]?.groups.tracks;
      const albums =
        page?.items.flatMap((item) =>
          item.release
            ? [
                {
                  reference: item.release,
                  label: item.detail
                    ? item.detail + " · " + sourceLabel(owner.source)
                    : sourceLabel(owner.source),
                },
              ]
            : [],
        ) ?? [];
      return { albums, incomplete: !page || page.total > limit };
    }),
  );
  return {
    albums: [
      ...new Map(
        rows.flatMap((row) => row.albums.map((album) => [album.reference, album] as const)),
      ).values(),
    ],
    incomplete: rows.some((row) => row.incomplete),
  };
}
