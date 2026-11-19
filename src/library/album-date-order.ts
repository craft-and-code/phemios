import { compareAlbumTitles } from "./filtering";
import type { Album } from "./types";

type DatedAlbum = Pick<Album, "title" | "year" | "releaseDate" | "reference">;

function date(album: DatedAlbum) {
  return album.releaseDate ?? (album.year === null ? "" : String(album.year).padStart(4, "0"));
}

/** Use source date precision, with undated editions last in both directions. */
export function compareAlbumDates(
  left: DatedAlbum,
  right: DatedAlbum,
  reverse: boolean,
  locale: string,
) {
  const a = date(left),
    b = date(right);
  if (!!a !== !!b) return a ? -1 : 1;
  const value =
    (a < b ? -1 : a > b ? 1 : 0) ||
    compareAlbumTitles(left.title, right.title, locale) ||
    left.reference.localeCompare(right.reference, locale);
  return reverse ? -value : value;
}
