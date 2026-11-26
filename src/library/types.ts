/** Presentation records; server entities will retain their stable Aède references. */
export interface Artist {
  sortName?: string;
  activity?: import("./artist-activity").ArtistActivity;
  reference: string;
  name: string;
  genre: string;
  country: string | null;
  countryCode?: string;
  /** Unlocalized MusicBrainz area retained for Aède country/region statistics navigation. */
  originArea?: string;
  biography: string;
  artwork: boolean;
  genres?: readonly string[];
  releaseRefs?: readonly string[];
  /** Editions whose album artist is this artist, across all catalogue pages. */
  principalReleaseCount?: number;
  coverRelease?: string;
  searchFields?: readonly string[];
  biographyCredit?: { url: string; lang: string; licence: string };
  media?: { banner: boolean; background: boolean; portrait: boolean; logo?: boolean };
  relations?: readonly {
    reference: string;
    name: string;
    weight: number;
    kind: string;
    source: string;
  }[];
}

/** A release edition, kept distinct from a recording or composition. */
export interface Album {
  /** Authoritative release-group identity; never inferred from display titles. */
  editionGroup?: string;
  audioFormats?: readonly import("./album-format").AlbumAudioFormat[];
  reference: string;
  artist: string | null;
  /** Display name of the principal artist, independent of the current artist window. */
  artistName?: string;
  title: string;
  year: number | null;
  releaseDate?: string;
  compilation: boolean;
  /** Derived from local tags/trusted cached metadata in Aède; absent in old caches. */
  releaseCategory?: import("./release-types").ReleaseCategory;
  /** Distinct discs present in Aède’s edition; absent in older engines/caches. */
  discCount?: number;
  /** Sourced genre labels in Aède’s presentation; owner tags belong to annotations/search fields. */
  tags: readonly string[];
  contributors?: readonly string[];
  /** Exact composer credit identities projected by Aède; absent in older caches. */
  composers?: readonly string[];
  composerNames?: Readonly<Record<string, string>>;
  searchFields?: readonly string[];
  cover?: boolean;
  trackCount?: number;
  addedAt?: number | null;
  note?: string;
  rating?: number;
  favourite?: boolean;
}

export type Interval = readonly [number, number];
export type RailMode = "years" | "alphabet" | "both" | "none";

/** Both active intervals intersect; hidden rails do not filter results. */
export interface Filters {
  recentOnly?: boolean | undefined;
  composers?: readonly string[];
  mode: RailMode;
  years: Interval;
  alphabet: Interval;
  includeUnknownYear: boolean;
  query: string;
  countries?: readonly (string | null)[];
  genre?: string | undefined;
  genres?: readonly string[];
}
