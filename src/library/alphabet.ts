import { navigationViewport } from "../navigation/scroll-position";
import type { Section } from "../navigation/routes";
import type { Album } from "./types";
import { normalizeName } from "./filtering";
export const alphabetLetters = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
/** Display and pointer scrubbing use the same order as the visible catalogue. */
export const alphabetOrder = (reverse = false): readonly string[] =>
  reverse ? [...alphabetLetters].reverse() : alphabetLetters;
/** Keep the catalogue's existing title normalization, including accented and numeric initials. */
export function albumInitial(title: string): string {
  const first = normalizeName(title).charAt(0);
  return /^[A-Z]$/.test(first) ? first : "#";
}
/** The same library-size threshold applies to each album catalogue; Cover Flow keeps its own navigation. */
export function alphabetVisible(
  count: number,
  threshold: number,
  coverFlow: boolean,
  section: Section = "albums",
) {
  return (
    ["artists", "albums", "boxsets", "compilations", "composers"].includes(section) &&
    threshold > 0 &&
    count >= threshold &&
    !coverFlow
  );
}

/** Landmarks follow the catalogue order, including credited composer names. */
export function albumAlphabetTitle(
  section: Section,
  album: Pick<Album, "reference" | "title">,
  composers?: ReadonlyMap<string, string>,
): string {
  return section === "composers" ? (composers?.get(album.reference) ?? "") : album.title;
}

/** Align the first matching row below the measured sticky header, without scrolling the shell. */
export function scrollToAlbum(node: HTMLElement): void {
  const shell = node.closest<HTMLElement>("main,[data-alphabet-viewport]");
  const viewport = navigationViewport(shell);
  if (!viewport) return;
  const view = viewport.getBoundingClientRect();
  const header = viewport.querySelector(".catalog-header")?.getBoundingClientRect();
  const edge =
    Math.max(view.top + viewport.clientTop, header?.bottom ?? view.top) +
    (viewport === shell ? 8 : 0);
  viewport.scrollTo({
    top: viewport.scrollTop + node.getBoundingClientRect().top - edge,
    behavior: "instant",
  });
}
