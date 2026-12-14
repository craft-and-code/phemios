import { t } from "../i18n";
import { validCollectionName } from "../navigation/collection-menu";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { collectionsChanged, collectionSummary } from "./collection-content";
import { readWorkshopPage } from "./collection-workshop-read";
import { workshopManualRule } from "./collection-workshop";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
/** A legacy API must not receive a newer browsing expression or a cross-session write. */
export async function saveBrowsingCollection(
  name: string,
  expression: string,
  isCurrent: () => boolean,
  source?: import("./sources").SourceId,
  freeze = false,
) {
  const status = source
    ? await requestAede<unknown>("/api/v1/status", {}, "GET", undefined, source)
    : await requestAede<unknown>("/api/v1/status");
  const capabilities =
    status && typeof status === "object"
      ? (status as { capabilities?: unknown }).capabilities
      : undefined;
  if (!isCurrent()) return;
  if (freeze) requireFrozenCreation(capabilities);
  if (!expression.startsWith("browse-v1:")) {
    if (!Array.isArray(capabilities) || !capabilities.includes("advanced_search"))
      throw new Error(t("Mettez à jour puis redémarrez Aède pour la recherche avancée."));
    if (isCurrent())
      await writeNewCollection(name, expression || "played:>=0", isCurrent, source, freeze);
    return;
  }
  if (!Array.isArray(capabilities) || !capabilities.includes("dynamic_browse_collections"))
    throw new Error(
      t(
        "Ce serveur ne prend pas encore en charge les collections depuis les filtres. Mettez à jour puis redémarrez Aède.",
      ),
    );
  const criteria = JSON.parse(expression.slice("browse-v1:".length)) as {
    genres?: unknown;
    view?: string;
  };
  if (criteria.view === "boxsets" && !capabilities.includes("dynamic_browse_boxsets"))
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour conserver les coffrets dans une collection."),
    );
  if (criteria.view === "composers" && !capabilities.includes("dynamic_browse_composers"))
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour conserver les compositeurs dans une collection."),
    );
  if (criteria.view === "tracks" && !capabilities.includes("dynamic_browse_tracks"))
    throw new Error(t("Mettez à jour puis redémarrez Aède pour conserver les filtres de pistes."));
  if (criteria.view === "label" && !capabilities.includes("dynamic_browse_label"))
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour conserver un label dans une collection."),
    );
  if (criteria.view === "tags" && !capabilities.includes("dynamic_browse_tags"))
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour conserver les étiquettes dans une collection."),
    );
  if (
    Array.isArray(criteria.genres) &&
    criteria.genres.length &&
    !capabilities.includes("dynamic_browse_genres")
  )
    throw new Error(
      t(
        "Ce serveur ne prend pas encore en charge plusieurs genres dans une collection. Mettez à jour puis redémarrez Aède.",
      ),
    );
  if (
    ["rated", "favourites"].includes(criteria.view ?? "") &&
    !capabilities.includes("dynamic_browse_personal")
  )
    throw new Error(
      t(
        "Mettez à jour puis redémarrez Aède pour conserver les notes et favoris dans une collection.",
      ),
    );
  await writeNewCollection(name, expression, isCurrent, source, freeze);
}

/** The caller confirms deletion and captures its owner before invoking this non-replayed mutation. */
export async function deleteSavedCollection(
  name: string,
  source: import("./sources").SourceId,
  isCurrent: () => boolean,
  id?: string,
  session?: import("./server").AccountSession,
): Promise<boolean> {
  if (!isCurrent()) return false;
  await requestAede(
    "/api/me/v1/collection",
    id ? { id } : { name },
    "DELETE",
    null,
    source,
    ...(session ? ([session] as const) : []),
  );
  return isCurrent();
}

/** Create a new owner collection; an existing rule must not be replaced implicitly. */
export async function createSavedCollection(
  name: string,
  expression: string,
  isCurrent: () => boolean,
  source?: import("./sources").SourceId,
  freeze = false,
  owner?: AccountSession,
): Promise<boolean> {
  if (!isCurrent()) return false;
  const canonicalName = name.trim();
  if (!validCollectionName(canonicalName))
    throw Error(t("Le nom de la collection doit contenir de 1 à 256 octets."));
  if (!expression.trim() || new TextEncoder().encode(expression).length > 8192)
    throw Error(t("La règle de la collection doit contenir de 1 à 8192 octets."));
  if (freeze) {
    const capabilities =
      source && owner
        ? await sourceCapabilities(source, owner)
        : (await requestAede<{ capabilities?: unknown }>("/api/v1/status", {}, "GET", null, source))
            ?.capabilities;
    if (!isCurrent()) return false;
    requireFrozenCreation(capabilities);
  }
  return writeNewCollection(canonicalName, expression, isCurrent, source, freeze, owner);
}
function requireFrozenCreation(capabilities: unknown) {
  if (!Array.isArray(capabilities) || !capabilities.includes("collection_rule_edit_v1"))
    throw new Error(
      t("Mettez à jour puis redémarrez Aède pour figer une collection à sa création."),
    );
}
/** Freeze exactly the chosen references in one owner-bound write. */
export async function saveWorkshopCollection(
  name: string,
  chosen: readonly string[],
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
) {
  if (!current()) return;
  const capabilities = await sourceCapabilities(source, owner);
  if (!current()) return;
  if (!capabilities.includes("advanced_search"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour la recherche avancée."));
  requireFrozenCreation(capabilities);
  const references = [...new Set(chosen)];
  if (
    !references.length ||
    references.some((ref) => !ref.startsWith("track:") || referenceSource(ref) !== source)
  )
    throw Error(t("Origines de collection incompatibles."));
  const expression = workshopManualRule(references, source);
  if (!expression) throw Error(t("La sélection est trop longue pour être figée en une fois."));
  let expectedTracks: number | undefined;
  if (capabilities.includes("collection_freeze_count_v1")) {
    expectedTracks = references.length;
  } else {
    const page = await readWorkshopPage(source, owner, expression, 0, current);
    if (!page || !current()) return;
    if (page.total !== references.length)
      throw Error(t("La bibliothèque a changé depuis la sélection des pistes."));
  }
  if (!current()) return;
  const raw = await putNewCollection(name.trim(), expression, source, true, owner, expectedTracks);
  collectionsChanged({ source, owner });
  if (!current()) return;
  const row = collectionSummary(raw);
  if (row.kind !== "manual") throw Error(t("Collection Aède invalide."));
  return row;
}

async function putNewCollection(
  name: string,
  expression: string,
  source: SourceId | undefined,
  freeze: boolean,
  owner?: AccountSession,
  expectedTracks?: number,
) {
  const body = {
    expression,
    create_only: true,
    ...(freeze ? { freeze: true } : {}),
    ...(expectedTracks === undefined ? {} : { expected_track_count: expectedTracks }),
  };
  return source
    ? requestAede(
        "/api/me/v1/collection",
        { name },
        "PUT",
        body,
        source,
        ...(owner ? ([owner] as const) : []),
      )
    : requestAede("/api/me/v1/collection", { name }, "PUT", body);
}

async function writeNewCollection(
  name: string,
  expression: string,
  isCurrent: () => boolean,
  source: import("./sources").SourceId | undefined,
  freeze: boolean,
  owner?: AccountSession,
): Promise<boolean> {
  if (!isCurrent()) return false;
  await putNewCollection(name, expression, source, freeze, owner);
  collectionsChanged({ source, owner });
  return isCurrent();
}
