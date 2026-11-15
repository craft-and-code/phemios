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
/** Apply the device threshold to an eligible catalogue; Cover Flow keeps its own navigation. */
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

/** Share the reading edge between letter jumps and the live index. */
export function catalogueReadingEdge(shell: HTMLElement, viewport: HTMLElement) {
  const view = viewport.getBoundingClientRect();
  const headerBottom = shell.querySelector(".catalog-header")?.getBoundingClientRect().bottom ?? 0;
  return Math.max(view.top + viewport.clientTop, headerBottom) + (viewport === shell ? 8 : 0);
}

/** Align the first matching row below the measured sticky header, without scrolling the shell. */
export function scrollToAlbum(node: HTMLElement): void {
  const shell = node.closest<HTMLElement>("main,[data-alphabet-viewport]");
  const viewport = navigationViewport(shell);
  if (!shell || !viewport) return;
  const edge = catalogueReadingEdge(shell, viewport);
  viewport.scrollTo({
    top: viewport.scrollTop + node.getBoundingClientRect().top - edge,
    behavior: "instant",
  });
}
