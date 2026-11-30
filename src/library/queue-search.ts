import { readCataloguePage } from "./catalogue-page";
import { matchesQueueMetadata } from "./queue-search-text";
import { locale, t } from "../i18n";
import type { Album, Artist } from "./types";
import type { AccountSession, Snapshot } from "./server";
import type { SourceId } from "./sources";
import { catalogOrigins, referenceSource } from "./sources";
import { compareAlbumTitles, normalizeName } from "./filtering";
import { parseTrackPage } from "./track-page";
import { parseM3UPage } from "./m3u-files";
import { validCollectionId } from "../navigation/collection-menu";
export const queueCategoryLabels = {
  all: "Tous",
  artists: "Artistes",
  albums: "Albums",
  tracks: "Pistes",
  m3u: "M3U",
  collections: "Collections",
} as const;
export type QueueCategory = keyof typeof queueCategoryLabels;
export interface QueueSearchItem {
  key: string;
  category?: Exclude<QueueCategory, "all">;
  title: string;
  detail: string;
  source: SourceId;
  reference?: string;
  album?: string;
  /** Authoritative full-discography size, independent of the loaded catalogue window. */
  principalReleaseCount?: number | undefined;
  covers?: readonly string[];
  collection?: string;
  collectionId?: string;
  radio?: import("../radio/directory").Station;
  alarmQueue?: readonly import("./alarm-queue").AlarmQueueEntry[];
  playlist?: { id: string; kind: "files" | "exports" };
}
export interface QueueSearchScope {
  categories?: readonly Exclude<QueueCategory, "all">[];
  category: QueueCategory;
  query: string;
  offset: number;
  owners: readonly { source: SourceId; session: AccountSession; snapshot?: Snapshot | undefined }[];
  albums: readonly Album[];
  artists: readonly Artist[];
}
type Request = (
  path: string,
  query: Record<string, string>,
  source: SourceId,
  owner: AccountSession,
) => Promise<unknown>;
/** One bounded page retains usable results when another source is unavailable. */
export interface QueueSearchPage {
  items: QueueSearchItem[];
  more: boolean;
  errors: string[];
}
/** Bounded explicit search uses public cached metadata and exact current-owner remote pages. */
export async function searchQueue(
  scope: QueueSearchScope,
  request: Request,
  current: () => boolean,
  options: {
    pickerAlbumOrder?: (source: SourceId, owner: AccountSession) => Promise<boolean>;
    m3uArtwork?: (source: SourceId, owner: AccountSession) => Promise<boolean>;
  } = {},
): Promise<QueueSearchPage> {
  if (scope.category === "all") {
    const categories: readonly Exclude<QueueCategory, "all">[] = scope.categories ?? [
      "tracks",
      "albums",
      "artists",
      "m3u",
      "collections",
    ];
    const pages = await Promise.all(
      categories.map(async (category) => {
        const page = await searchQueue({ ...scope, category }, request, current, options);
        return { ...page, items: page.items.map((row) => ({ ...row, category })) };
      }),
    );
    if (!current()) return { items: [], more: false, errors: [] };
    const term = normalizeName(scope.query);
    return {
      items: pages
        .flatMap((page) => page.items)
        .sort(
          (a, b) =>
            Number(normalizeName(b.title) === term) - Number(normalizeName(a.title) === term),
        ),
      more: pages.some((page) => page.more),
      errors: [...new Set(pages.flatMap((page) => page.errors))],
    };
  }
  const query = normalizeName(scope.query),
    matches = (text: string) => normalizeName(text).includes(query);
  const artistNames = new Map(
    scope.category === "albums" ? scope.artists.map((a) => [a.reference, a.name]) : [],
  );
  const principalArtists = new Set(
    scope.category === "artists" ? scope.albums.map((album) => album.artist) : [],
  );
  const items: QueueSearchItem[] = [],
    errors: string[] = [];
  let more = false;
  // Public cached catalogue visibility is independent of permission to append or read private lists.
  const retained = catalogOrigins(scope.albums.map((album) => album.reference));
  const sources = ["albums", "artists"].includes(scope.category)
    ? (["local", "server"] as const).flatMap((source) => {
        const owner = scope.owners.find((entry) => entry.source === source);
        return retained.includes(source) || owner?.snapshot?.catalogueOnDemand
          ? [{ source, ...owner }]
          : [];
      })
    : scope.owners;
  for (const { source, session, snapshot } of sources) {
    if (!current()) return { items: [], more: false, errors: [] };
    const failed = (error: unknown) => {
      if (current())
        errors.push(
          `${source === "local" ? t("Local") : t("Serveur")} · ${error instanceof Error ? error.message : String(error)}`,
        );
    };
    try {
      if (
        (scope.category === "albums" || scope.category === "artists") &&
        session &&
        snapshot?.catalogueOnDemand
      ) {
        const kind = scope.category;
        const pickerSort = kind === "albums" && (await options.pickerAlbumOrder?.(source, session));
        if (!current()) return { items: [], more: false, errors: [] };
        const page = await readCataloguePage(
          kind,
          source,
          snapshot,
          {
            sort: pickerSort ? "picker" : "name",
            ...(query ? { q: query } : {}),
            ...(kind === "artists" ? { view: "artists" } : {}),
          },
          scope.offset,
          50,
          (path, query) => request(path, query, source, session),
        );
        if (!current()) return { items: [], more: false, errors: [] };
        more ||= page.total > scope.offset + 50;
        items.push(
          ...page.items.map((row) => ({
            key: row.reference,
            reference: row.reference,
            source,
            ...("title" in row
              ? {
                  title: row.title,
                  album: row.reference,
                  detail: [artistNames.get(row.artist ?? ""), row.year].filter(Boolean).join(" · "),
                }
              : {
                  title: row.name,
                  detail: t("Discographie"),
                  principalReleaseCount: row.principalReleaseCount,
                }),
          })),
        );
      } else if (scope.category === "albums" || scope.category === "artists") {
        const rows =
          scope.category === "albums"
            ? scope.albums
                .filter(
                  (a) =>
                    referenceSource(a.reference) === source &&
                    (matches([a.title, artistNames.get(a.artist ?? ""), a.year].join(" ")) ||
                      matchesQueueMetadata(a.searchFields ?? [], scope.query)),
                )
                .map((a) => ({
                  key: a.reference,
                  reference: a.reference,
                  album: a.reference,
                  title: a.title,
                  detail: [artistNames.get(a.artist ?? "") ?? t("Artistes divers"), a.year]
                    .filter(Boolean)
                    .join(" · "),
                  source,
                }))
            : scope.artists
                .filter(
                  (a) =>
                    referenceSource(a.reference) === source &&
                    (matches(a.name) || matchesQueueMetadata(a.searchFields ?? [], scope.query)) &&
                    principalArtists.has(a.reference),
                )
                .map((a) => ({
                  key: a.reference,
                  reference: a.reference,
                  title: a.name,
                  detail: t("Discographie"),
                  principalReleaseCount: a.principalReleaseCount,
                  source,
                }));
        rows.sort((a, b) =>
          scope.category === "albums"
            ? compareAlbumTitles(a.title, b.title)
            : a.title.localeCompare(b.title),
        );
        more ||= rows.length > scope.offset + 50;
        items.push(...rows.slice(scope.offset, scope.offset + 50));
      } else if (!session) {
        continue;
      } else if (scope.category === "tracks") {
        const page = parseTrackPage(
          await request(
            "/api/v1/presentation/tracks",
            {
              offset: String(scope.offset),
              limit: "50",
              ...(scope.query.trim() ? { q: scope.query.trim() } : {}),
            },
            source,
            session,
          ),
          scope.offset,
        );
        more ||= page.total > scope.offset + 50;
        items.push(
          ...page.items.map((row) => ({
            key: row.reference,
            reference: row.reference,
            title: row.title,
            detail: row.album_title ?? t("Sans album"),
            source,
            ...(row.release ? { album: row.release } : {}),
          })),
        );
      } else if (scope.category === "m3u") {
        const artwork = await options.m3uArtwork?.(source, session).catch(() => false);
        for (const kind of ["files", "exports"] as const) {
          if (!current()) break;
          try {
            const path = kind === "files" ? "/api/me/v1/m3u-files" : "/api/me/v1/m3u";
            const query = {
              offset: String(scope.offset),
              limit: "50",
              ...(scope.query.trim() ? { q: scope.query.trim() } : {}),
            };
            const read = (parameters: Record<string, string>) =>
              request(path, parameters, source, session);
            // The library inventory can still be read while the catalogue needed for artwork is cold.
            const reply = artwork
              ? await read({ ...query, artwork: "true" }).catch((failure: unknown) => {
                  if (!current()) throw failure;
                  return read(query);
                })
              : await read(query);
            const page = parseM3UPage(reply, scope.offset, kind, source);
            more ||= page.total > scope.offset + 50;
            items.push(
              ...page.items.map((row) => ({
                key: `${source}:${row.id}`,
                title: row.name,
                detail: kind === "files" ? t("Fichier de la bibliothèque") : t("Export enregistré"),
                source,
                playlist: { id: row.id, kind },
                ...(row.artwork ? { covers: row.artwork.albums } : {}),
              })),
            );
          } catch (error) {
            failed(error);
          }
        }
      } else {
        const rows: QueueSearchItem[] = [];
        const formatCount = new Intl.NumberFormat(locale());
        let total = 1;
        for (let offset = 0; offset < total; offset += 50) {
          if (!current()) break;
          const page = (await request(
            "/api/me/v1/collections",
            { offset: String(offset), limit: "50" },
            source,
            session,
          )) as {
            items?: {
              id?: unknown;
              name?: unknown;
              expression?: unknown;
              track_count?: unknown;
              release_refs?: unknown;
            }[];
            total?: unknown;
            offset?: unknown;
          };
          if (
            !page ||
            !Array.isArray(page.items) ||
            !Number.isSafeInteger(page.total) ||
            Number(page.total) > 2048 ||
            Number(page.total) < offset + page.items.length ||
            page.offset !== offset ||
            page.items.length !== Math.min(50, Number(page.total) - offset)
          )
            throw Error(t("Page Aède invalide."));
          total = Number(page.total);
          for (const row of page.items) {
            if (
              typeof row.name !== "string" ||
              typeof row.expression !== "string" ||
              (row.id !== undefined && !validCollectionId(row.id))
            )
              throw Error(t("Collection Aède invalide."));
            if (matches(row.name)) {
              const covers = Array.isArray(row.release_refs)
                ? row.release_refs
                    .filter(
                      (ref): ref is string =>
                        typeof ref === "string" &&
                        ref.startsWith("release:") &&
                        referenceSource(ref) === source,
                    )
                    .slice(0, 4)
                : [];
              rows.push({
                key: `${source}:collection:${row.id ?? row.name}`,
                title: row.name,
                detail:
                  typeof row.track_count === "number" &&
                  Number.isSafeInteger(row.track_count) &&
                  row.track_count >= 0
                    ? t(
                        row.track_count === 1 ? "{0} piste" : "{0} pistes",
                        formatCount.format(row.track_count),
                      )
                    : t("Collection"),
                source,
                collection: row.name,
                ...(covers.length ? { covers } : {}),
                ...(row.id === undefined ? {} : { collectionId: row.id }),
              });
            }
          }
        }
        more ||= rows.length > scope.offset + 50;
        items.push(...rows.slice(scope.offset, scope.offset + 50));
      }
    } catch (error) {
      failed(error);
    }
  }
  return current() ? { items, more, errors } : { items: [], more: false, errors: [] };
}
