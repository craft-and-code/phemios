import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { workshopDrawSize, workshopPageSize, workshopVacancies } from "./collection-workshop";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { parseTrackPage, type CatalogTrack } from "./track-page";

type WorkshopPage = ReturnType<typeof parseTrackPage>;

export function sameWorkshopPage(previous: WorkshopPage, next: WorkshopPage) {
  return (
    previous.total === next.total &&
    previous.scannedAt === next.scannedAt &&
    previous.revision === next.revision &&
    previous.resultRevision === next.resultRevision &&
    JSON.stringify(previous.items) === JSON.stringify(next.items)
  );
}

/** A redraw can resume only after reading a fresh first page. */
export class WorkshopCatalogueChanged extends Error {
  readonly scannedAt: number;

  constructor(scannedAt: number, message = t("La sélection a changé. Réessayez.")) {
    super(message);
    this.scannedAt = scannedAt;
  }
}

/** Read a single bounded window of the active owner's matching tracks, without search side effects. */
export async function readWorkshopPage(
  source: SourceId,
  owner: AccountSession,
  expression: string,
  offset: number,
  current: () => boolean,
) {
  if (!current()) return;
  const capabilities = await sourceCapabilities(source, owner);
  if (!current()) return;
  if (!capabilities.includes("advanced_search"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour la recherche avancée."));
  const raw = await requestAede(
    "/api/me/v1/search",
    { expression, offset: String(offset), limit: String(workshopPageSize) },
    "GET",
    null,
    source,
    owner,
  );
  if (!current()) return;
  const page = parseTrackPage(raw, offset);
  if (
    page.items.some(
      (row) =>
        referenceSource(row.reference) !== source ||
        (row.release !== null && referenceSource(row.release) !== source),
    )
  )
    throw Error(t("Origines incompatibles."));
  return page;
}

/** Find enough fresh tracks and consider neighbouring windows for album variety. */
export async function nextWorkshopPage(
  first: WorkshopPage,
  after: number,
  displayed: readonly CatalogTrack[],
  kept: () => ReadonlyMap<string, CatalogTrack>,
  read: (offset: number) => Promise<WorkshopPage | undefined>,
  current: () => boolean,
) {
  const visible = new Set(displayed.map((track) => track.reference));
  const previousAlbums = new Set(displayed.map((track) => track.release));
  const unseen = new Map<string, CatalogTrack>();
  let candidates: CatalogTrack[] = [];
  let sampled = 0;
  let offset = after;
  do {
    if (!current()) return;
    const next = offset + workshopPageSize;
    offset = next < first.total ? next : 0;
    const page = offset ? await read(offset) : first;
    if (!page || !current()) return;
    if (
      page.total !== first.total ||
      page.scannedAt !== first.scannedAt ||
      page.revision !== first.revision ||
      page.resultRevision !== first.resultRevision
    )
      throw new WorkshopCatalogueChanged(page.scannedAt);
    const selected = kept();
    for (const track of page.items)
      if (!visible.has(track.reference)) unseen.set(track.reference, track);
    candidates = [...unseen.values()].filter((track) => !selected.has(track.reference));
    if (candidates.length || sampled) sampled++;
    const newAlbums = new Set(
      candidates.flatMap((track) =>
        !track.release || !previousAlbums.has(track.release)
          ? [track.release ?? track.reference]
          : [],
      ),
    );
    const vacancies = workshopVacancies(displayed, selected);
    const needed = vacancies || workshopDrawSize;
    const variedFullRedraw = !vacancies && sampled === 1 && newAlbums.size === candidates.length;
    const sampledEnough = sampled >= 3 && candidates.length >= needed;
    if (newAlbums.size >= needed || variedFullRedraw || sampledEnough) break;
  } while (offset !== after);
  return candidates.length ? { offset, candidates, complete: offset === after } : null;
}
