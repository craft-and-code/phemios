import { createEffect, createMemo, createSignal } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "./context";
import { createDiagnosticRead } from "./diagnostic-read";
import { normalizeName } from "./filtering";
import { recentAlbumStart } from "./recent-albums";
import { demandPage, type Kind } from "./catalogue-page";
import { engineReference, referenceSource, type SourceId } from "./sources";
import type { Filters } from "./types";

export const CATALOGUE_PAGE_SIZE = 50;
export { demandPage };

export function catalogueFilters(filters: Filters, reverse: boolean, now?: number) {
  return {
    sort: "name",
    ...(filters.recentOnly && now !== undefined
      ? { added_min: String(recentAlbumStart(now)), added_max: String(now) }
      : {}),
    order: reverse ? "desc" : "asc",
    ...(filters.query.trim() ? { q: normalizeName(filters.query.trim()) } : {}),
    ...(["both", "alphabet"].includes(filters.mode)
      ? { initial_min: String(filters.alphabet[0]), initial_max: String(filters.alphabet[1]) }
      : {}),
    ...(["both", "years"].includes(filters.mode)
      ? {
          year_min: String(filters.years[0]),
          year_max: String(filters.years[1]),
          unknown_year: String(filters.includeUnknownYear),
        }
      : {}),
  };
}

/** A view retains only its current window, scoped to the exact query, source and login across publications. */
export function createDemandCatalogue<K extends Kind>(
  kind: K,
  options: () =>
    false | { query: Record<string, string>; source?: SourceId; composers?: readonly string[] },
) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const input = options();
    if (!input) return false;
    const sources = (["local", "server"] as const).flatMap((source) => {
      if (input.source && source !== input.source) return [];
      const snapshot = library.publicSnapshot(source);
      const session = source === "local" ? library.localSession() : library.serverSession();
      return snapshot?.catalogueOnDemand ? [{ source, snapshot, session }] : [];
    });
    return sources.length ? { ...input, sources } : false;
  });
  const selection = createMemo(
    () => {
      const current = scope();
      if (!current) return;
      return {
        query: JSON.stringify([current.query, current.composers]),
        policy: library.parental.viewScope(),
        sessions: current.sources.map(({ source, session }) => ({ source, session })),
      };
    },
    undefined,
    {
      equals: (a, b) =>
        a === b ||
        (!!a &&
          !!b &&
          a.query === b.query &&
          a.policy === b.policy &&
          a.sessions.length === b.sessions.length &&
          a.sessions.every(
            (row, index) =>
              row.source === b.sessions[index]?.source &&
              row.session === b.sessions[index]?.session,
          )),
    },
  );
  const [paging, setPaging] = createSignal<{
    selection: ReturnType<typeof selection>;
    offset: number;
  }>();
  const offset = () => (paging()?.selection === selection() ? (paging()?.offset ?? 0) : 0);
  const window = createMemo(() => {
    const selected = selection();
    return selected && { selected, offset: offset() };
  });
  const read = createDiagnosticRead(
    () => {
      const current = scope();
      return current && { ...current, offset: offset(), window: window() };
    },
    async (key, admission) => {
      const pages = await Promise.all(
        key.sources.map(async ({ source, snapshot, session }) => {
          try {
            if (!session)
              throw new Error(t("Reconnectez Aède pour consulter les albums et artistes."));
            const composers = key.composers?.filter(
              (reference) => referenceSource(reference) === source,
            );
            if (key.composers?.length && !composers?.length) return { items: [], total: 0 };
            return await demandPage(
              kind,
              source,
              session,
              snapshot,
              composers?.length
                ? {
                    ...key.query,
                    composers: JSON.stringify(composers.map((ref) => engineReference(ref, source))),
                  }
                : key.query,
              key.offset,
              CATALOGUE_PAGE_SIZE,
            );
          } catch (failure) {
            return {
              items: [],
              total: 0,
              error: failure instanceof Error ? failure.message : String(failure),
            };
          }
        }),
      );
      const items = pages.flatMap((page) => page.items);
      if (admission.current())
        for (const [index, page] of pages.entries()) {
          const source = key.sources[index]!;
          library.rememberCatalogue(source.source, source.snapshot, kind, page.items);
        }
      return {
        items,
        window: key.window,
        more: pages.some((page) => page.total > key.offset + CATALOGUE_PAGE_SIZE),
        total: pages.length === 1 ? pages[0]!.total : undefined,
        resultCount: pages.reduce((total, page) => total + page.total, 0),
        error: pages.flatMap((page) => ("error" in page ? [page.error] : [])).join(" · "),
      };
    },
  );
  const [retained, setRetained] = createSignal<ReturnType<typeof read.current>>();
  createEffect(() => {
    const current = read.current();
    if (current && !current.error) setRetained(current);
    else if (retained()?.window !== window()) setRetained(undefined);
  });
  return {
    ...read,
    current: () => {
      const current = read.current();
      const saved = retained();
      return (!current || current.error) && saved && saved.window === window() ? saved : current;
    },
    error: () => read.current()?.error || read.error(),
    active: () => !!scope(),
    offset,
    setOffset: (offset: number) => setPaging({ selection: selection(), offset }),
  };
}

export function createDemandEntity<K extends Kind>(kind: K, reference: () => string | undefined) {
  const library = useLibrary();
  const identity = createMemo(() => {
    const ref = reference();
    const session = ref ? library.sessionFor(ref) : undefined;
    return ref && session ? { ref, session, policy: library.parental.viewScope() } : undefined;
  });
  return createDiagnosticRead(
    () => {
      const held = identity();
      if (!held) return false;
      const source = referenceSource(held.ref);
      const snapshot = library.publicSnapshot(source);
      return snapshot?.catalogueOnDemand ? { ...held, identity: held, source, snapshot } : false;
    },
    async (key, admission) => {
      const page = await demandPage(
        kind,
        key.source,
        key.session,
        key.snapshot,
        { ref: key.ref },
        0,
        1,
      );
      const row = page.items[0];
      if (page.total > 1) throw new Error(t("Catalogue Aède invalide."));
      if (!row) return undefined;
      if (admission.current())
        library.rememberCatalogue(key.source, key.snapshot, kind, page.items);
      return row;
    },
    { retainWithin: (key) => key.identity },
  );
}
