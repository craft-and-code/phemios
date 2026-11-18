import { t } from "../i18n";
import { readCollectionRadios, collectionSummary } from "./collection-content";
import { requestAede } from "../platform/desktop";
import { parseTrackPage } from "./track-page";
import { referenceSource, type SourceId } from "./sources";
import { validCollectionId } from "../navigation/collection-menu";
import type { AccountSession } from "./server";
import type { Album } from "./types";
/** Resolve the latest private rule into exact matching tracks, without expanding matching releases. */
export async function readCollectionPlayback(
  selector: string | { id: string },
  source: SourceId,
  session: AccountSession,
  albums: readonly Album[],
  scannedAt: number | undefined,
  current: () => boolean,
  allowRadios = true,
) {
  if (!current()) return;
  if (typeof selector !== "string" && !validCollectionId(selector.id))
    throw Error(t("Collection Aède invalide."));
  const rule = await requestAede<{
    id?: unknown;
    name: unknown;
    expression: unknown;
    kind?: unknown;
    revision?: unknown;
  }>(
    "/api/me/v1/collection",
    typeof selector === "string" ? { name: selector } : { id: selector.id },
    "GET",
    null,
    source,
    session,
  );
  if (!current()) return;
  if (
    !rule ||
    typeof rule !== "object" ||
    (typeof selector === "string"
      ? rule.name !== selector
      : rule.id !== selector.id || rule.kind === undefined) ||
    typeof rule.expression !== "string" ||
    (rule.kind !== "manual" && !rule.expression) ||
    rule.expression.length > 8192 ||
    (rule.kind === "manual" && (typeof rule.id !== "string" || typeof rule.revision !== "string"))
  )
    throw new Error(t("Collection Aède invalide."));
  const modern = rule.kind === undefined ? undefined : collectionSummary(rule);
  if ((modern?.radio_count ?? 0) > 0 && !allowRadios)
    throw Error(
      t(
        "Cette collection contient des radios et ne peut pas être exportée comme fichiers audio ou M3U.",
      ),
    );
  let releases: Map<string, Album> | undefined;
  const albumTotal = (release: string) => {
    releases ??= new Map(albums.map((a) => [a.reference, a]));
    return releases.get(release)?.trackCount;
  };
  const items: {
    radio?: import("../radio/directory").Station;
    reference: string;
    title: string;
    release: string | null;
    number: number;
    album_total: number;
    duration_ms?: number | null;
    album?: unknown;
  }[] = [];
  const seen = new Set<string>();
  let count: number | undefined,
    epoch = scannedAt;
  for (let offset = 0; count === undefined || offset < count; offset += 50) {
    if (!current()) return;
    const response = await requestAede(
      "/api/me/v1/search",
      modern
        ? {
            collection_id: modern.id,
            revision: modern.revision,
            offset: String(offset),
            limit: "50",
          }
        : { expression: rule.expression, offset: String(offset), limit: "50" },
      "GET",
      null,
      source,
      session,
    );
    if (!current()) return;
    const page = parseTrackPage(response, offset);
    if ((page.total < 1 && !modern?.radio_count) || page.total > 4096)
      throw new Error(t("Sélection vide ou supérieure à 4096 pistes."));
    if (
      (count !== undefined && count !== page.total) ||
      (epoch !== undefined && epoch !== page.scannedAt)
    )
      throw new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
    count = page.total;
    epoch = page.scannedAt;
    for (const row of page.items) {
      if (row.release !== null && referenceSource(row.release) !== source)
        throw new Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
      const number = row.release === null ? 1 : row.album_position,
        total = row.release === null ? 1 : (row.album?.track_count ?? albumTotal(row.release));
      if (
        seen.has(row.reference) ||
        referenceSource(row.reference) !== source ||
        !Number.isSafeInteger(number) ||
        !Number.isSafeInteger(total) ||
        !number ||
        !total ||
        number > total
      )
        throw new Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
      seen.add(row.reference);
      items.push({
        reference: row.reference,
        title: row.title,
        release: row.release,
        number,
        album_total: total,
        duration_ms: row.duration_ms,
        ...(row.album ? { album: row.album } : {}),
      });
    }
  }
  if (modern?.radio_count) {
    const stations = await readCollectionRadios(modern, source, session, current);
    if (!current() || !stations) return;
    for (const station of stations)
      items.push({
        reference: `radio:@phemios/${source}/${station.uuid}`,
        title: station.name,
        release: null,
        number: 1,
        album_total: 1,
        radio: station,
      });
    if (items.length > 4096) throw Error(t("Collection Aède invalide."));
  }
  return { items };
}
