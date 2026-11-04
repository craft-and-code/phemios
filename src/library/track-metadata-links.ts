import type { Artist, Album } from "./types";
import type { TrackDetail } from "./track-detail";
import { normalizeName } from "./filtering";
import { referenceSource, type SourceId } from "./sources";
export type MetadataBrowse = {
  kind: "browse";
  section: "artists" | "albums" | "genres" | "labels";
  query: string;
  year?: number;
};
export type MetadataTarget =
  | { kind: "route"; href: string; external?: boolean }
  | { kind: "label"; name: string; source: SourceId }
  | MetadataBrowse;
// Aède already normalizes file-format aliases: trackid denotes the release track,
// while recordingid denotes the recording (Picard's canonical internal names).
const musicbrainzPages = new Map([
  ["musicbrainzalbumartistid", "artist"],
  ["musicbrainzartistid", "artist"],
  ["musicbrainzalbumid", "release"],
  ["musicbrainzreleasegroupid", "release-group"],
  ["musicbrainzrecordingid", "recording"],
  ["musicbrainztrackid", "track"],
  ["musicbrainzreleasetrackid", "track"],
  ["musicbrainzworkid", "work"],
  ["musicbrainzlabelid", "label"],
]);
function artistMetadataField(field: string): boolean {
  return (
    [
      "artist",
      "artists",
      "trackartist",
      "trackartists",
      "albumartist",
      "albumartists",
      "artistsort",
      "albumartistsort",
      "trackartistsort",
      "performer",
      "performers",
      "lyricist",
      "lyricswriter",
      "composer",
      "composers",
      "conductor",
      "arranger",
      "producer",
      "remixer",
      "engineer",
      "mixingengineer",
      "masteringengineer",
      "choir",
      "mixer",
      "editor",
      "orchestra",
      "ensemble",
      "band",
      "soloist",
      "soloists",
      "writer",
      "writers",
      "vocals",
      "vocalist",
      "backgroundvocals",
      "executiveproducer",
      "coproducer",
      "recordingengineer",
      "assistantengineer",
      "soundengineer",
      "albumproducer",
      "albumengineer",
      "albummixer",
      "albumarranger",
      "albummasteringengineer",
      "djmixer",
    ].includes(field) || field.startsWith("performer")
  );
}
/** Segment displayed credits only; preserved joiners never become names or graph identities. */
export function trackMetadataParts(
  key: string,
  value: string,
  detail: Pick<TrackDetail, "reference" | "credits">,
): { value: string; literal: boolean }[] {
  if (!artistMetadataField(key.toLowerCase().replace(/[^a-z]/g, "")))
    return [{ value, literal: false }];
  const source = referenceSource(detail.reference);
  const credited = new Set(
    detail.credits
      .filter((row) => referenceSource(row.reference) === source)
      .map((row) => normalizeName(row.name)),
  );
  const chunks = value.split(/(\s*;\s*)/);
  // Standalone names explicitly repeated in the tag also identify its featured members.
  const named = new Set([
    ...credited,
    ...chunks.filter((_, index) => index % 2 === 0).map(normalizeName),
  ]);
  return chunks.flatMap((chunk, index) => {
    if (!chunk) return [];
    if (index % 2) return [{ value: chunk, literal: true }];
    const members = chunk.split(/(\s+(?:feat\.?|featuring|ft\.?)\s+)/i);
    // Keep an exact composite/group credit when Aède does not name its purported members.
    if (
      credited.has(normalizeName(chunk)) &&
      !members.filter((_, index) => index % 2 === 0).every((part) => named.has(normalizeName(part)))
    )
      return [{ value: chunk, literal: false }];
    return members
      .map((part, index) => ({ value: part, literal: index % 2 === 1 }))
      .filter((part) => Boolean(part.value));
  });
}
/** Match exact source-owned identities; raw names without a unique entity open an explicit catalogue search. */
export function trackMetadataTarget(
  key: string,
  value: string,
  detail: Pick<TrackDetail, "reference" | "release" | "credits">,
  artists: readonly Artist[],
  albums: readonly Album[],
): MetadataTarget | undefined {
  const field = key.toLowerCase().replace(/[^a-z]/g, ""),
    name = normalizeName(value),
    source = referenceSource(detail.reference);
  if (!name) return;
  const page = musicbrainzPages.get(field);
  if (page) {
    const id = value.trim();
    return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
      ? {
          kind: "route",
          href: `https://musicbrainz.org/${page}/${id.toLowerCase()}`,
          external: true,
        }
      : undefined;
  }
  const browse = (section: MetadataBrowse["section"]): MetadataBrowse => ({
    kind: "browse",
    section,
    query: value,
  });
  const link = (kind: "artist" | "album", reference: string): MetadataTarget => ({
    kind: "route",
    href: `#/${kind}/${encodeURIComponent(reference)}`,
  });
  if (["genre", "genres"].includes(field)) return browse("genres");
  if (["label", "recordlabel", "publisher", "organization"].includes(field))
    return { kind: "label", name: value, source };
  if (["album", "albumtitle"].includes(field)) {
    const matches = albums.filter(
      (album) => referenceSource(album.reference) === source && normalizeName(album.title) === name,
    );
    const selected = matches.find((album) => album.reference === detail.release);
    return selected
      ? link("album", selected.reference)
      : matches.length === 1
        ? link("album", matches[0]!.reference)
        : browse("albums");
  }
  if (["date", "year", "originaldate", "originalyear"].includes(field)) {
    const year = /^(\d{4})(?:[-/]|$)/.exec(value.trim())?.[1];
    return year ? { kind: "browse", section: "albums", query: "", year: Number(year) } : undefined;
  }
  if (artistMetadataField(field)) {
    const matchesFor = (candidate: string) =>
      new Set([
        ...detail.credits
          .filter(
            (credit) =>
              referenceSource(credit.reference) === source &&
              normalizeName(credit.name) === candidate,
          )
          .map((credit) => credit.reference),
        ...artists
          .filter(
            (artist) =>
              referenceSource(artist.reference) === source &&
              normalizeName(artist.name) === candidate,
          )
          .map((artist) => artist.reference),
      ]);
    let matches = matchesFor(name);
    if (!matches.size && ["artistsort", "albumartistsort", "trackartistsort"].includes(field)) {
      const parts = value.split(",").map((part) => part.trim());
      if (parts.length === 2 && parts.every(Boolean))
        matches = matchesFor(normalizeName(`${parts[1]} ${parts[0]}`));
    }
    return matches.size === 1 ? link("artist", [...matches][0]!) : browse("artists");
  }
}
