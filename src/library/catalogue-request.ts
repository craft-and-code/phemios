import { t } from "../i18n";
import { sourceCapabilities } from "./album-visibility";
import { requestAede } from "../platform/desktop";
import type { AccountSession, Snapshot } from "./server";
import type { SourceId } from "./sources";
import { readCataloguePage, type CatalogueRow, type Kind } from "./catalogue-page";

/** Bind a pure catalogue page reader to the captured native or Web account. */
export async function demandPage<K extends Kind>(
  kind: K,
  source: SourceId,
  session: AccountSession,
  snapshot: Snapshot,
  query: Record<string, string>,
  offset: number,
  limit: number,
) {
  if (
    kind === "albums" &&
    query.separate_editions === "false" &&
    !(await sourceCapabilities(source, session)).includes("grouped_album_browse_v1")
  )
    throw Error(t("Mettez à jour puis redémarrez Aède pour regrouper les éditions d’albums."));
  return readCataloguePage(kind, source, snapshot, query, offset, limit, (path, query) =>
    requestAede(path, query, "GET", null, source, session),
  );
}

type BrowsePage = Awaited<ReturnType<typeof demandPage<Kind>>>;
let browsePages = new WeakMap<
  Snapshot,
  WeakMap<
    AccountSession,
    Map<
      string,
      {
        promise: Promise<BrowsePage>;
        expiresAt: number;
      }
    >
  >
>();
const browsePageLifetime = 30_000;
const browsePageLimit = 16;

/** Reuse confirmed browse windows and share in-flight reads within one catalogue publication and login. */
export function browseCataloguePage<K extends Kind>(
  kind: K,
  source: SourceId,
  session: AccountSession,
  snapshot: Snapshot,
  query: Record<string, string>,
  offset: number,
  limit: number,
  policy: unknown,
) {
  let accounts = browsePages.get(snapshot);
  if (!accounts) browsePages.set(snapshot, (accounts = new WeakMap()));
  let pages = accounts.get(session);
  if (!pages) accounts.set(session, (pages = new Map()));
  const id = JSON.stringify([kind, source, policy, Object.entries(query).sort(), offset, limit]);
  const existing = pages.get(id);
  if (existing && existing.expiresAt > Date.now()) {
    pages.delete(id);
    pages.set(id, existing);
    return existing.promise as Promise<BrowsePage & { items: CatalogueRow<K>[] }>;
  }
  if (existing) pages.delete(id);
  const entry = {
    expiresAt: Infinity,
    promise: demandPage(kind, source, session, snapshot, query, offset, limit),
  };
  pages.set(id, entry);
  if (pages.size > browsePageLimit) pages.delete(pages.keys().next().value!);
  void entry.promise.then(
    () => {
      entry.expiresAt = Date.now() + browsePageLifetime;
    },
    () => {
      if (pages.get(id) === entry) pages.delete(id);
    },
  );
  return entry.promise;
}

export function invalidateCatalogueBrowse() {
  browsePages = new WeakMap();
}
