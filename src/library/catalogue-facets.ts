import { createMemo } from "solid-js";
import { t } from "../i18n";
import { sourceCapabilities } from "./album-visibility";
import { requestAede } from "../platform/desktop";
import { useLibrary } from "./context";
import { createDiagnosticRead } from "./diagnostic-read";
import type { AccountSession, Snapshot } from "./server";
import type { SourceId } from "./sources";

type Kind = "countries" | "genres" | "album_genres" | "track_genres";

/** A facet from a different catalogue publication needs a new snapshot before retry. */
export class CatalogueFacetPublicationChanged extends Error {
  constructor() {
    super(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
  }
}

/** Read only distinct filter choices, with the same publication checks as catalogue rows. */
export async function readCatalogueFacets(
  kind: Kind,
  source: SourceId,
  session: AccountSession,
  snapshot: Snapshot,
  current: () => boolean,
) {
  const keys = new Set<string | null>();
  let total: number | undefined;
  const limit = 200;
  do {
    if (!current()) throw new Error(t("Chargement annulé."));
    const offset = keys.size;
    const page = await requestAede<{
      total: number;
      offset: number;
      limit: number;
      scanned_at: number;
      catalog_revision: string;
      items: { key: unknown }[];
    }>(
      "/api/v1/presentation/facets",
      { kind, offset: String(offset), limit: String(limit) },
      "GET",
      null,
      source,
      session,
    );
    if (!current()) throw new Error(t("Chargement annulé."));
    if (
      !page ||
      !Number.isSafeInteger(page.scanned_at) ||
      page.scanned_at < 0 ||
      typeof page.catalog_revision !== "string"
    )
      throw new Error(t("Catalogue Aède invalide."));
    if (
      page.scanned_at !== snapshot.scannedAt ||
      page.catalog_revision !== snapshot.catalogueOnDemand?.revision
    )
      throw new CatalogueFacetPublicationChanged();
    if (
      !Array.isArray(page.items) ||
      page.offset !== offset ||
      page.limit !== limit ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      (total !== undefined && total !== page.total) ||
      page.items.length !== Math.min(limit, Math.max(0, page.total - offset))
    )
      throw new Error(t("Catalogue Aède invalide."));
    total = page.total;
    for (const row of page.items) {
      const key = row?.key;
      if (!(typeof key === "string" && key.length > 0) && !(key === null && kind === "countries"))
        throw new Error(t("Catalogue Aède invalide."));
      if (keys.has(key)) throw new Error(t("Catalogue Aède invalide."));
      keys.add(key);
    }
  } while (keys.size < total);
  return [...keys];
}

/** Use the genres available to the engine's track query, with a legacy artist-facet fallback. */
export async function readTrackGenreFacets(
  source: SourceId,
  owner: AccountSession,
  snapshot: Snapshot,
  current: () => boolean,
) {
  if (!current()) return;
  const capabilities = await sourceCapabilities(source, owner);
  if (!current()) return;
  const kind = capabilities.includes("catalogue_track_genres_v1") ? "track_genres" : "genres";
  return readCatalogueFacets(kind, source, owner, snapshot, current);
}

export function createCatalogueFacets(view: () => string) {
  const library = useLibrary();
  const availability = createMemo(() =>
    (["local", "server"] as const)
      .filter((source) => library.publicSnapshot(source)?.catalogueOnDemand)
      .join(","),
  );
  const window = createMemo(() => ({
    kind: view(),
    availability: availability(),
    policy: library.parental.viewScope(),
    local: library.localSession(),
    server: library.serverSession(),
  }));
  return createDiagnosticRead(
    () => {
      const name = window().kind;
      if (name !== "countries" && name !== "genres") return false;
      const kind: Kind = name;
      const sources = (["local", "server"] as const).flatMap((source) => {
        const snapshot = library.publicSnapshot(source);
        const session = source === "local" ? library.localSession() : library.serverSession();
        return snapshot?.catalogueOnDemand && session ? [{ source, session, snapshot }] : [];
      });
      return sources.length ? { kind, sources, window: window() } : false;
    },
    async (held, admission) => {
      const pages = await Promise.allSettled(
        held.sources.map(async ({ source, session, snapshot }) => {
          const kind =
            held.kind === "genres" &&
            (await sourceCapabilities(source, session)).includes("catalogue_album_genres_v1")
              ? "album_genres"
              : held.kind;
          return readCatalogueFacets(kind, source, session, snapshot, admission.current);
        }),
      );
      const failures = pages.flatMap((page) =>
        page.status === "rejected" ? [String(page.reason)] : [],
      );
      if (failures.length === pages.length) throw new Error(failures.join(" · "));
      return {
        keys: [
          ...new Set(pages.flatMap((page) => (page.status === "fulfilled" ? page.value : []))),
        ],
        error: failures.join(" · "),
      };
    },
    { retainWithin: (key) => key.window, retainOnError: true },
  );
}
