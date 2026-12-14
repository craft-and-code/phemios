import { t } from "../i18n";
import { advancedExpression, blankSearch, queueExpression, quoteQuery } from "./advanced-search";
import { engineReference, type SourceId } from "./sources";
import type { CatalogTrack } from "./track-page";

export type WorkshopIdea = "favourites" | "unplayed" | "all";
export const workshopDrawSize = 10;
export const workshopPageSize = 50;
export const workshopTrackLimit = 4096;
const engineRuleLimit = 8192;

/** Use the same exact, source-bound rule for selection admission and frozen creation. */
export function workshopManualRule(
  references: Iterable<string>,
  source: SourceId,
): string | undefined {
  const rule = queueExpression(Array.from(references, (ref) => engineReference(ref, source)));
  return new TextEncoder().encode(rule).length <= engineRuleLimit ? rule : undefined;
}

/** The preview and intelligent collection use the same owner-private Aède rule. */
export function workshopExpression(idea: WorkshopIdea, genre: string, decade: string): string {
  const criteria = blankSearch();
  if (idea === "favourites") criteria.favourite = "true";
  if (idea === "unplayed") criteria.ranges.played = ["0", "0"];
  if (decade) criteria.ranges.year = [decade, String(Number(decade) + 9)];
  const rule = advancedExpression(criteria);
  if (genre.includes("\0")) throw Error(t("Critères de recherche invalides."));
  const expression = [rule, genre && `genre:=${quoteQuery(genre)}`].filter(Boolean).join(" AND ");
  if (new TextEncoder().encode(expression).length > engineRuleLimit)
    throw Error(t("Critères de recherche trop longs."));
  return expression || '""';
}

/** Count the spaces left after removing kept tracks from the visible cards. */
export function workshopVacancies(
  previous: readonly CatalogTrack[],
  kept: ReadonlyMap<string, CatalogTrack>,
) {
  return workshopDrawSize - previous.filter((track) => !kept.has(track.reference)).length;
}

/** Refill vacant slots in place, or renew a full draw when no slots were freed. */
export function workshopDraw(
  page: readonly CatalogTrack[],
  previous: readonly CatalogTrack[],
  kept: ReadonlyMap<string, CatalogTrack>,
  random = Math.random,
): CatalogTrack[] {
  const vacancies = workshopVacancies(previous, kept);
  const visible = new Set(previous.map((track) => track.reference));
  const fresh = page.filter((track) => !visible.has(track.reference) && !kept.has(track.reference));
  for (let at = fresh.length - 1; at > 0; at--) {
    const other = Math.floor(random() * (at + 1));
    [fresh[at], fresh[other]] = [fresh[other]!, fresh[at]!];
  }
  const previousAlbums = new Set(previous.map((track) => track.release));
  const represented = new Set<string>();
  const newAlbums: CatalogTrack[] = [];
  const returningAlbums: CatalogTrack[] = [];
  const albumRepeats: CatalogTrack[] = [];
  for (const track of fresh) {
    const album = track.release;
    if (album && represented.has(album)) {
      albumRepeats.push(track);
    } else {
      if (album) represented.add(album);
      (album && previousAlbums.has(album) ? returningAlbums : newAlbums).push(track);
    }
  }
  const ordered = [...newAlbums, ...returningAlbums, ...albumRepeats];
  if (!vacancies) ordered.push(...previous);
  const replacements = new Map<string, CatalogTrack>();
  for (const track of ordered) {
    if (!replacements.has(track.reference)) replacements.set(track.reference, track);
    if (replacements.size === (vacancies || workshopDrawSize)) break;
  }
  const freshCards = [...replacements.values()];
  if (!vacancies) return freshCards;

  let used = 0;
  const cards: CatalogTrack[] = [];
  for (const track of previous) {
    const card = kept.has(track.reference) ? freshCards[used++] : track;
    if (card) cards.push(card);
  }
  return [...cards, ...freshCards.slice(used)];
}

/** Draw just one from the displayed unselected tracks, with at least two genuine choices. */
export function randomWorkshopTrack(
  displayed: readonly CatalogTrack[],
  kept: ReadonlyMap<string, CatalogTrack>,
  random = Math.random,
) {
  const options = displayed.filter((track) => !kept.has(track.reference));
  return options.length > 1 ? options[Math.floor(random() * options.length)] : undefined;
}
