import { requestAede } from "../platform/desktop";
import { validCollectionId } from "../navigation/collection-menu";
import { sourceCapabilities } from "./album-visibility";
import { t } from "../i18n";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { collectionSummary, type CollectionSummary } from "./collection-content";

export async function saveCollectionFavourite(
  id: string,
  favourite: boolean,
  source: SourceId,
  owner: AccountSession,
) {
  if (!validCollectionId(id)) throw Error(t("Collection Aède invalide."));
  const answer = await requestAede<{ favourite?: unknown }>(
    "/api/me/v1/collection",
    { id },
    "PATCH",
    { favourite },
    source,
    owner,
  );
  if (collectionSummary(answer).id !== id || answer.favourite !== favourite)
    throw Error(t("Collection Aède invalide."));
}

export function collectionCardCovers(covers: unknown): string[] {
  return Array.isArray(covers)
    ? covers
        .filter((ref): ref is string => typeof ref === "string" && ref.startsWith("release:"))
        .slice(0, 4)
    : [];
}

/** Confirmed collection metadata and actions from the private favourites projection. */
export type FavouriteCollection = CollectionSummary & {
  favourite: true;
  listen_later?: boolean;
  covers: string[];
  createdAt: number;
};

/** The directory total counts collections without evaluating their contents or loading artwork. */
export async function readFavouriteCollectionCount(
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  const capabilities = await sourceCapabilities(source, owner);
  if (!current() || !capabilities.includes("collection_cover_actions_v1")) return;
  const page = await requestAede<{ total: number }>(
    "/api/me/v1/collections",
    {
      favourites: "true",
      ...(capabilities.includes("collection_directory_v1") && { directory: "true" }),
      limit: "1",
    },
    "GET",
    null,
    source,
    owner,
  );
  if (!page || !Number.isSafeInteger(page.total) || page.total < 0)
    throw Error(t("Liste des collections invalide ou modifiée ; actualisez-la."));
  return page.total;
}

/** Load an account's full set of favourite collections within the catalogue's existing paging limits. */
export async function readFavouriteCollections(
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  if (!(await sourceCapabilities(source, owner)).includes("collection_cover_actions_v1"))
    return { supported: false, rows: [] };
  const rows: FavouriteCollection[] = [];
  const seen = new Set<string>();
  let previous: { total: number; scanned_at: number } | undefined;
  for (let offset = 0; !previous || offset < previous.total; offset += 50) {
    if (!current()) return { supported: true, rows: [] };
    const page = await requestAede<{
      items: {
        favourite: unknown;
        listen_later?: unknown;
        release_refs?: unknown;
        created_at: number;
      }[];
      total: number;
      scanned_at: number;
      offset: number;
      limit: number;
    }>(
      "/api/me/v1/collections",
      { favourites: "true", offset: String(offset), limit: "50" },
      "GET",
      null,
      source,
      owner,
    );
    if (!current()) return { supported: true, rows: [] };
    if (
      !page ||
      !Array.isArray(page.items) ||
      !Number.isSafeInteger(page.total) ||
      page.total < offset ||
      page.total > 4096 ||
      !Number.isSafeInteger(page.scanned_at) ||
      page.scanned_at < 0 ||
      (previous && (previous.total !== page.total || previous.scanned_at !== page.scanned_at)) ||
      page.offset !== offset ||
      page.limit !== 50 ||
      page.items.length !== Math.min(50, page.total - offset)
    )
      throw Error(t("Liste des collections invalide ou modifiée ; actualisez-la."));
    previous = page;
    for (const item of page.items) {
      const row = collectionSummary(item);
      if (
        item.favourite !== true ||
        (item.listen_later !== undefined && typeof item.listen_later !== "boolean") ||
        seen.has(row.id) ||
        !Number.isSafeInteger(item.created_at) ||
        item.created_at < 0
      )
        throw Error(t("Liste des collections invalide ou modifiée ; actualisez-la."));
      seen.add(row.id);
      rows.push({
        ...row,
        favourite: true,
        ...(typeof item.listen_later === "boolean" ? { listen_later: item.listen_later } : {}),
        covers: collectionCardCovers(item.release_refs),
        createdAt: item.created_at,
      });
    }
  }
  return { supported: true, rows };
}
