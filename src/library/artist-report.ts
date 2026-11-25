import type { Artist, Album } from "./types";
import type { Annotation } from "./server";
import type { ArtistRelations } from "./catalogue-relations";
import type { MissingAlbum } from "./missing";
import type { WikipediaArticle } from "../encyclopedia/wikipedia";

/** One captured source/account export; personal notes are saved values, never editor drafts. */
export interface ArtistReport {
  artist: Artist;
  relations: ArtistRelations;
  albums: readonly Album[];
  missing: readonly MissingAlbum[];
  annotation: Annotation | null;
  biography?: WikipediaArticle | undefined;
  generatedAt: number;
  imageNotice?: string;
  imageCredits?: readonly { source: string; credit: string; licence: string }[];
  noteBlocks?: readonly { heading: boolean; text: string }[];
}
