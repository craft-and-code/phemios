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

function rowReadingEdge(content: HTMLElement, shell: HTMLElement, viewport: HTMLElement) {
  const header = content
    .closest(".page,.collection-album-results")
    ?.querySelector(".page-sticky-header:not([hidden])");
  return Math.max(
    catalogueReadingEdge(shell, viewport),
    header?.getBoundingClientRect().bottom ?? 0,
  );
}

const alignedRows = new WeakMap<HTMLElement, { row: WeakRef<HTMLElement>; top: number }>();

/** A clamped or shared grid row can keep the explicit destination visible. */
export function alignedCatalogueRow(
  content: HTMLElement,
  shell: HTMLElement,
  viewport: HTMLElement,
  selector: string,
) {
  const alignment = alignedRows.get(viewport);
  if (!alignment || Math.abs(alignment.top - viewport.scrollTop) > 1) return;
  const row = alignment.row.deref();
  if (!row || !content.contains(row) || !row.matches(selector)) return;
  const rect = row.getBoundingClientRect();
  if (
    rect.bottom > rowReadingEdge(content, shell, viewport) + 1 &&
    rect.top < viewport.getBoundingClientRect().bottom
  )
    return row;
}

/** Capture the row at the reading edge before switching layouts. */
export function visibleCatalogueRow(content: HTMLElement | undefined, selector: string) {
  const shell = content?.closest<HTMLElement>("main,[data-alphabet-viewport]");
  const viewport = navigationViewport(shell ?? null);
  if (!content || !shell || !viewport) return;
  const aligned = alignedCatalogueRow(content, shell, viewport, selector);
  if (aligned) return aligned;
  const edge = rowReadingEdge(content, shell, viewport);
  const rows = content.querySelectorAll<HTMLElement>(selector);
  let first = 0,
    end = rows.length;
  while (first < end) {
    const middle = Math.floor((first + end) / 2);
    if (rows[middle]!.getBoundingClientRect().bottom <= edge + 1) first = middle + 1;
    else end = middle;
  }
  return rows[first];
}

/** Position of a card relative to the reading edge of its catalogue. */
export function catalogueCardOffset(node: HTMLElement): number {
  const shell = node.closest<HTMLElement>("main,[data-alphabet-viewport]");
  const viewport = navigationViewport(shell);
  return shell && viewport
    ? node.getBoundingClientRect().top - rowReadingEdge(node, shell, viewport)
    : 0;
}

/** Align the matching row below the measured sticky header. */
export function scrollToAlbum(node: HTMLElement, offset = 0): void {
  const shell = node.closest<HTMLElement>("main,[data-alphabet-viewport]");
  const viewport = navigationViewport(shell);
  if (!shell || !viewport) return;
  const align = (edge: number) =>
    viewport.scrollTo({
      top: viewport.scrollTop + node.getBoundingClientRect().top - edge - offset,
      behavior: "instant",
    });
  const edge = rowReadingEdge(node, shell, viewport);
  align(edge);
  // A header that was in normal flow may have become sticky during the jump.
  const pinnedEdge = rowReadingEdge(node, shell, viewport);
  if (Math.abs(pinnedEdge - edge) > 1) align(pinnedEdge);
  alignedRows.set(viewport, { row: new WeakRef(node), top: viewport.scrollTop });
}
