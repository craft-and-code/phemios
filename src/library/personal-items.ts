/** UI kinds retain their independent Aède identities; All is a presentation filter only. */
export type PersonalItemKind = "artist" | "album" | "track" | "label";
export type PersonalKind = "all" | "artists" | "albums" | "tracks" | "labels" | "collections";
export type PersonalSelectionMode = "ratings" | "favourites";
/** Catalogue metadata contains no playback, account or mutation service. */
export interface PersonalItem {
  reference: string;
  kind: PersonalItemKind;
  title: string;
  metadata: string;
  createdAt?: number | undefined;
  audioFormat?: string;
  logo?: boolean | undefined;
  rating?: number | null | undefined;
}
