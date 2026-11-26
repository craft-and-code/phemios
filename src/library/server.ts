import { parseArtistActivity } from "./artist-activity";
import { parseReleaseCategory } from "./release-types";
import { parseAlbumFormats } from "./album-format";
import { parseParentalPolicy, type ParentalPolicy } from "./parental-controls";
import { t } from "../i18n";
import { parseCatalogTrack, type CatalogTrack } from "./track-page";
import { parseLabel, parseLabelDetail, type LabelSummary, type LabelDetail } from "./labels";
import { referenceSource } from "./sources";
import type { Album, Artist } from "./types";
export type CachedLabel = LabelSummary & LabelDetail;
export interface Snapshot {
  artists: Artist[];
  albums: Album[];
  /** Absent in legacy caches; an empty array means a complete synchronized empty projection. */
  tracks?: CatalogTrack[];
  /** The catalogue exposes tracks online without a complete track cache. */
  tracksOnDemand?: true;
  catalogueOnDemand?: CatalogueDemand;
  labels?: CachedLabel[];
  server: string;
  accountId: string;
  scannedAt: number;
  cachedAt?: string;
  parentalEnabled?: boolean;
  parentalRevision?: number;
  parentalPolicy?: ParentalPolicy;
}
export interface Annotation {
  preferred_edition?: boolean;
  reference: string;
  loved: boolean;
  catalogue_title?: string;
  created_at?: number;
  /** Private omission from implicit album playback; explicit track play remains available. */
  album_hidden?: boolean;
  excluded_videos?: string[];
  album_dsp?: string;
  album_dsp_revision?: string;
  rating: number | null;
  note: string | null;
  tags: string[];
}
export interface Track {
  reference: string;
  title: string;
  duration_ms: number | null;
  analyses: unknown[];
  analysis_available?: boolean;
  /** Presence hint only; the explicit lyrics read validates content and source identity. */
  lyrics_available?: boolean;
  /** Confirmed timing when the engine inspected the current source. */
  lyrics_synced?: boolean | null;
  path?: string;
}
export interface AccountSession {
  /** Non-secret native process generation for private-file admission. */
  nativeSession?: string;
  server: string;
  account: { id: string; username: string; role: string; parental_enabled?: boolean };
}
const regions = new Intl.DisplayNames(["fr"], { type: "region" });
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("Réponse Aède invalide."));
  return value as Record<string, unknown>;
}
function string(value: unknown, field?: string): string {
  if (typeof value !== "string")
    throw new Error(field ? t("Champ Aède invalide : {0}.", field) : t("Champ Aède invalide."));
  return value;
}
function strings(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string"))
    throw new Error(t("Liste Aède invalide."));
  return value as string[];
}
/** Nested reference slots reuse native federation mapping, including already installed bridges. */
function parseComposers(value: unknown): Pick<Album, "composers" | "composerNames"> {
  if (!Array.isArray(value)) throw new Error(t("Liste Aède invalide."));
  const names: [string, string][] = [];
  const composers = value.map((value) => {
    const row = object(value);
    const reference = string(row.reference);
    if (!reference.startsWith("artist:") || reference === "artist:")
      throw new Error(t("Champ Aède invalide."));
    if (row.name !== undefined && row.name !== null) names.push([reference, string(row.name)]);
    return reference;
  });
  return { composers, ...(names.length ? { composerNames: Object.fromEntries(names) } : {}) };
}
function relations(value: unknown): NonNullable<Artist["relations"]> {
  if (!Array.isArray(value)) throw new Error(t("Relations Aède invalides."));
  return value.map((value) => {
    const row = object(value);
    if (!Number.isSafeInteger(row.weight) || Number(row.weight) < 0)
      throw new Error(t("Poids de relation Aède invalide."));
    return {
      reference: string(row.reference),
      name: string(row.name),
      weight: Number(row.weight),
      kind: string(row.kind),
      source: string(row.source),
    };
  });
}
export interface CatalogueDemand {
  artists: number;
  albums: number;
  labels: number;
  tracks: number;
  revision: string;
  years?: readonly [number, number];
}
export function parseCatalogueDemand(value: unknown): CatalogueDemand {
  const row = object(value);
  const count = (key: string) => {
    const value = row[key];
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > 0xffffffff
    )
      throw new Error(t("Catalogue Aède invalide."));
    return value;
  };
  if (
    Object.keys(row).length !== (row.years === undefined ? 5 : 6) ||
    typeof row.revision !== "string" ||
    !/^\d{1,20}$/.test(row.revision)
  )
    throw new Error(t("Catalogue Aède invalide."));
  let years: CatalogueDemand["years"];
  if (row.years !== undefined && row.years !== null) {
    const range = row.years;
    if (
      !Array.isArray(range) ||
      range.length !== 2 ||
      !range.every(Number.isInteger) ||
      range[0] < 1 ||
      range[1] > 9999 ||
      range[0] > range[1]
    )
      throw new Error(t("Catalogue Aède invalide."));
    years = [range[0], range[1]];
  }
  return {
    artists: count("artists"),
    albums: count("albums"),
    labels: count("labels"),
    tracks: count("tracks"),
    revision: row.revision,
    ...(years ? { years } : {}),
  };
}
export function parseArtist(value: unknown): Artist {
  const row = object(value);
  const code =
    typeof row.country_code === "string" && /^[A-Z]{2}$/.test(row.country_code)
      ? row.country_code
      : undefined;
  const principalReleaseCount = row.principal_release_count;
  if (
    principalReleaseCount !== undefined &&
    (typeof principalReleaseCount !== "number" ||
      !Number.isSafeInteger(principalReleaseCount) ||
      principalReleaseCount < 0)
  )
    throw new Error(t("Champ Aède invalide."));
  const media = object(row.media ?? {});
  const credit = row.biography_credit ? object(row.biography_credit) : undefined;
  const artist: Artist = {
    ...(typeof row.sort_name === "string" ? { sortName: row.sort_name } : {}),
    reference: string(row.reference),
    name: string(row.name),
    genre: string(row.genre),
    genres: strings(row.genres ?? []),
    country: code ? (regions.of(code) ?? code) : row.country === null ? null : string(row.country),
    biography: string(row.biography),
    artwork: false,
    releaseRefs: strings(row.release_refs ?? []),
    ...(principalReleaseCount === undefined ? {} : { principalReleaseCount }),
    ...(typeof row.cover_release === "string" && row.cover_release.startsWith("release:")
      ? { coverRelease: row.cover_release }
      : {}),
    searchFields: strings(row.search_fields ?? []),
    media: {
      banner: media.banner === true,
      background: media.background === true,
      portrait: media.portrait === true,
      ...(typeof media.logo === "boolean" ? { logo: media.logo } : {}),
    },
    relations: relations(row.relations ?? []),
  };
  const activity = parseArtistActivity(row.activity);
  if (activity) artist.activity = activity;
  if (code) artist.countryCode = code;
  const origin = object(row.origin ?? {});
  if (typeof origin.area === "string" && origin.area.trim()) artist.originArea = origin.area.trim();
  if (credit)
    artist.biographyCredit = {
      url: string(credit.url),
      lang: string(credit.lang),
      licence: string(credit.licence),
    };
  return artist;
}

export function parseAlbum(value: unknown): Album {
  const row = object(value);
  if (
    row.year !== null &&
    (!Number.isInteger(row.year) || Number(row.year) < 1 || Number(row.year) > 9999)
  )
    throw new Error(t("Année Aède invalide."));
  if (row.added_at != null && (!Number.isSafeInteger(row.added_at) || Number(row.added_at) < 0))
    throw new Error(t("Date d’ajout Aède invalide."));
  if (
    row.disc_count !== undefined &&
    (!Number.isSafeInteger(row.disc_count) || Number(row.disc_count) < 0)
  )
    throw new Error(t("Champ Aède invalide : {0}.", "album.disc_count"));
  return {
    ...(typeof row.edition_group === "string" && row.edition_group
      ? { editionGroup: row.edition_group }
      : {}),
    ...(row.release_category === undefined
      ? {}
      : { releaseCategory: parseReleaseCategory(row.release_category) }),
    ...(row.disc_count === undefined ? {} : { discCount: Number(row.disc_count) }),
    ...(row.audio_formats === undefined
      ? {}
      : { audioFormats: parseAlbumFormats(row.audio_formats) }),
    addedAt: row.added_at == null ? null : Number(row.added_at),
    reference: string(row.reference, "album.reference"),
    artist: row.artist === null ? null : string(row.artist, "album.artist"),
    ...(typeof row.artist_name === "string" && row.artist_name.trim()
      ? { artistName: row.artist_name }
      : {}),
    title: string(row.title, "album.title"),
    year: row.year as number | null,
    ...(typeof row.release_date === "string" &&
    /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(row.release_date)
      ? { releaseDate: row.release_date }
      : {}),
    compilation: row.compilation === true,
    tags: strings(row.tags),
    contributors: strings(row.contributors ?? []),
    ...(row.composers === undefined ? {} : parseComposers(row.composers)),
    cover: row.cover === true,
    trackCount: Number(row.track_count),
    searchFields: strings(row.search_fields ?? []),
  } satisfies Album;
}

/** Reject malformed snapshots instead of silently hiding entities or inventing origins. */
export function parseSnapshot(value: unknown): Snapshot {
  const snapshot = object(value);
  if (!Array.isArray(snapshot.artists) || !Array.isArray(snapshot.albums))
    throw new Error(t("Catalogue Aède invalide."));
  const artists = snapshot.artists.map(parseArtist),
    albums = snapshot.albums.map(parseAlbum);
  const catalogueOnDemand =
    snapshot.catalogueOnDemand === undefined
      ? undefined
      : parseCatalogueDemand(snapshot.catalogueOnDemand);
  if (
    catalogueOnDemand &&
    (artists.length ||
      albums.length ||
      snapshot.labels !== undefined ||
      snapshot.tracksOnDemand !== true ||
      !Number.isSafeInteger(snapshot.scannedAt) ||
      Number(snapshot.scannedAt) < 0)
  )
    throw new Error(t("Catalogue Aède invalide."));
  const tracks =
    snapshot.tracks === undefined
      ? undefined
      : (() => {
          if (!Array.isArray(snapshot.tracks)) throw new Error(t("Catalogue Aède invalide."));
          return snapshot.tracks.map(parseCatalogTrack);
        })();
  if (
    snapshot.tracksOnDemand !== undefined &&
    (snapshot.tracksOnDemand !== true || tracks !== undefined || snapshot.parentalEnabled === true)
  )
    throw new Error(t("Catalogue Aède invalide."));
  const labels =
    snapshot.labels === undefined
      ? undefined
      : (() => {
          if (!Array.isArray(snapshot.labels)) throw new Error(t("Catalogue Aède invalide."));
          return snapshot.labels.map((raw): CachedLabel => {
            const summary = parseLabel(raw);
            const detail = parseLabelDetail(raw, summary.reference);
            if (
              summary.releaseCount !== detail.releases.length ||
              new Set(detail.releases).size !== detail.releases.length
            )
              throw new Error(t("Label Aède invalide."));
            return { ...summary, ...detail };
          });
        })();
  if (
    tracks?.some(
      (track) =>
        track.release && referenceSource(track.reference) !== referenceSource(track.release),
    )
  )
    throw new Error(t("Catalogue Aède invalide."));
  for (const rows of [artists, albums, ...(tracks ? [tracks] : []), ...(labels ? [labels] : [])])
    if (new Set(rows.map((row) => row.reference)).size !== rows.length)
      throw new Error(t("Références Aède dupliquées."));
  return {
    ...(snapshot.parentalPolicy !== undefined
      ? { parentalPolicy: parseParentalPolicy(snapshot.parentalPolicy) }
      : {}),
    ...(typeof snapshot.parentalEnabled === "boolean"
      ? { parentalEnabled: snapshot.parentalEnabled }
      : {}),
    ...(Number.isSafeInteger(snapshot.parentalRevision) && Number(snapshot.parentalRevision) >= 0
      ? { parentalRevision: Number(snapshot.parentalRevision) }
      : {}),
    artists,
    albums,
    ...(tracks ? { tracks } : {}),
    ...(snapshot.tracksOnDemand === true ? { tracksOnDemand: true } : {}),
    ...(catalogueOnDemand ? { catalogueOnDemand } : {}),
    ...(labels ? { labels } : {}),
    server: string(snapshot.server),
    accountId: string(snapshot.accountId),
    scannedAt: Number(snapshot.scannedAt),
    ...(typeof snapshot.cachedAt === "string" ? { cachedAt: snapshot.cachedAt } : {}),
  };
}
/** Only validated attributed web links may be made clickable. */
export function sourceLink(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
