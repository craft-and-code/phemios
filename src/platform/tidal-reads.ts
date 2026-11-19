import type { TidalPage, TidalRequest } from "../components/TidalAlbums";

const MIN_READ_INTERVAL_MS = 60_000;
const MAX_PAGES = 64;

function pageKey(request: TidalRequest, cursor?: string) {
  return JSON.stringify([
    request.kind,
    request.kind === "search" ? request.query.trim().normalize("NFC") : "",
    cursor,
  ]);
}

/** Coalesce reads within one account and keep the last confirmed page during revalidation. */
export function createTidalReads(
  fetchPage: (request: TidalRequest, cursor?: string) => Promise<TidalPage | null>,
  now: () => number = () => performance.now(),
) {
  interface Read {
    pending: boolean;
    until: number;
    page: TidalPage | null | undefined;
    result: Promise<TidalPage | null>;
  }
  const pages = new Map<string, Read>();
  return {
    cached: (request: TidalRequest) => pages.get(pageKey(request))?.page,
    clear: () => pages.clear(),
    read(request: TidalRequest, cursor?: string) {
      const key = pageKey(request, cursor);
      const previous = pages.get(key);
      if (previous && (previous.pending || previous.until > now())) return previous.result;
      if (!previous && pages.size >= MAX_PAGES) {
        for (const [id, entry] of pages) {
          if (!entry.pending && entry.until <= now()) pages.delete(id);
          if (pages.size < MAX_PAGES) break;
        }
        if (pages.size >= MAX_PAGES)
          return Promise.reject(
            new Error("Limite TIDAL atteinte. Réessayez dans quelques instants."),
          );
      }
      const read: Read = {
        pending: true,
        until: Infinity,
        page: previous?.page,
        result: Promise.resolve()
          .then(() => fetchPage(request, cursor))
          .then((page) => {
            read.page = page;
            return page;
          })
          .finally(() => {
            read.pending = false;
            read.until = now() + MIN_READ_INTERVAL_MS;
          }),
      };
      pages.set(key, read);
      return read.result;
    },
  };
}
