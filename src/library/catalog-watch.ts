import { createEffect, onCleanup } from "solid-js";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";

/** New engines publish an opaque revision; older engines retain date/count detection. */
function marker(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid catalogue marker");
  const row = value as Record<string, unknown>;
  if (row.catalog_revision !== undefined) {
    if (typeof row.catalog_revision !== "string" || !/^\d{1,20}$/.test(row.catalog_revision))
      throw Error("Invalid catalogue revision");
    const artwork = row.artwork_revision;
    if (artwork !== undefined && (typeof artwork !== "string" || !/^\d{1,20}$/.test(artwork)))
      throw Error("Invalid artwork revision");
    return JSON.stringify([row.catalog_revision, artwork]);
  }
  const fields = [row.scanned_at, row.files, row.artists, row.releases, row.recordings, row.tracks];
  if (
    !Number.isSafeInteger(row.scanned_at) ||
    Number(row.scanned_at) < 0 ||
    fields.some(
      (value) => value !== undefined && (!Number.isSafeInteger(value) || Number(value) < 0),
    )
  )
    throw Error("Invalid catalogue date or counts");
  return JSON.stringify(fields);
}

/** Poll only connected authorities; publication changes reload data without remounting views.
 * One pending probe per source, exact-login admission and disposal discard late replies.
 * Failed probes retain the cache; the existing connection monitor owns connectivity feedback.
 */
export function createCatalogWatch(options: {
  session: (source: SourceId) => AccountSession | undefined;
  busy: () => boolean;
  read: (source: SourceId, owner: AccountSession) => Promise<unknown>;
  refresh: (source: SourceId) => Promise<boolean>;
  synchronizedRevision?: (source: SourceId) => string | undefined;
}) {
  for (const source of ["local", "server"] as const)
    createEffect(() => {
      const owner = options.session(source);
      if (!owner) return;
      let disposed = false,
        confirmed: string | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const current = () => !disposed && options.session(source) === owner;
      const schedule = () => {
        if (current()) timer = setTimeout(() => void poll(), 5000);
      };
      async function poll() {
        timer = undefined;
        try {
          if (!current() || options.busy()) return;
          const publication = await options.read(source, owner!);
          const next = marker(publication);
          if (!current() || options.busy() || next === confirmed) return;
          // Revision zero means this server has not published an artwork-only change.
          // A first probe matching a freshly synchronized catalogue can seed the watcher.
          const synchronized = options.synchronizedRevision?.(source);
          const summary = publication as {
            indexed_catalogue_revision?: unknown;
            artwork_revision?: unknown;
          };
          if (
            confirmed === undefined &&
            synchronized !== undefined &&
            summary.indexed_catalogue_revision === synchronized &&
            summary.artwork_revision === "0"
          ) {
            confirmed = next;
            return;
          }
          if (await options.refresh(source)) {
            if (current()) confirmed = next;
          }
        } catch {
          // Never acknowledge a failed refresh: retry the same revision on the next probe.
        } finally {
          schedule();
        }
      }
      schedule();
      onCleanup(() => {
        disposed = true;
        clearTimeout(timer);
      });
    });
}
