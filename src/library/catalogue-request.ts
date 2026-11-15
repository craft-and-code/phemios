import { requestAede } from "../platform/desktop";
import type { AccountSession, Snapshot } from "./server";
import type { SourceId } from "./sources";
import { readCataloguePage, type Kind } from "./catalogue-page";

/** Bind a pure catalogue page reader to the captured native or Web account. */
export function demandPage<K extends Kind>(
  kind: K,
  source: SourceId,
  session: AccountSession,
  snapshot: Snapshot,
  query: Record<string, string>,
  offset: number,
  limit: number,
) {
  return readCataloguePage(kind, source, snapshot, query, offset, limit, (path, query) =>
    requestAede(path, query, "GET", null, source, session),
  );
}
