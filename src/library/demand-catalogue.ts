import { batch, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { mergeTrackHistograms } from "./track-browsing";
import type { TrackHistogram } from "./track-page";
import { t } from "../i18n";
import { sourceCapabilities } from "./album-visibility";
import { afterAedeReadContention } from "./aede-read-contention";
import { useLibrary } from "./context";
import { createDiagnosticRead } from "./diagnostic-read";
import { createCatalogueScroll, joinCatalogueRows } from "./catalogue-scroll";
import { normalizeName } from "./filtering";
import { recentAlbumStart } from "./recent-albums";
import type { BrowseOrder, CatalogueLandmark, Kind, CatalogueRow } from "./catalogue-page";
import { browseCataloguePage, demandPage } from "./catalogue-request";
import {
  CATALOGUE_PAGE_SIZE,
  CATALOGUE_APPEND_SIZE,
  scrollCatalogueLimit,
  type CataloguePosition,
} from "./catalogue-window";
import { engineReference, referenceSource, type SourceId } from "./sources";
import type { Filters } from "./types";

export { CATALOGUE_PAGE_SIZE } from "./catalogue-window";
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

/** A direct album/artist link can resolve before any browse page is open. */
export function createCatalogueEntity<K extends Kind>(
  kind: K,
  reference: () => string | undefined,
) {
  const library = useLibrary();
  const read = createDemandEntity(kind, reference);
  return {
    ...read,
    current: () => {
      const ref = reference();
      const rows = library[kind]() as readonly CatalogueRow<K>[];
      return ref ? (rows.find((row) => row.reference === ref) ?? read.current()) : undefined;
    },
  };
}

/** A view retains only its current window, scoped to the exact query, source and login across publications. */
export function createDemandCatalogue<K extends Kind>(
  kind: K,
  options: () =>
    | false
    | {
        query: Record<string, string>;
        source?: SourceId;
        composers?: readonly string[];
        alphabet?: boolean;
        scroll?: boolean;
      },
  continuous: boolean | (() => boolean) = false,
  showHistogram?: () => boolean,
  retainedPosition?: () => CataloguePosition | undefined,
) {
  const library = useLibrary();
  const isContinuous = () => (typeof continuous === "function" ? continuous() : continuous);
  const query = createMemo(
    () => {
      const input = options();
      return (
        input && {
          ...input,
          continuous: isContinuous(),
          key: JSON.stringify([
            input.query,
            input.composers,
            input.alphabet,
            input.scroll,
            isContinuous(),
          ]),
        }
      );
    },
    undefined,
    {
      // A card or annotation update can recreate the caller's props without changing its request.
      equals: (a, b) => a === b || (!!a && !!b && a.source === b.source && a.key === b.key),
    },
  );
  const scope = createMemo(() => {
    const input = query();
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
        key: current.scroll
          ? JSON.stringify([
              current.key,
              current.sources.map(({ snapshot }) => [
                snapshot.scannedAt,
                snapshot.catalogueOnDemand?.revision,
              ]),
            ])
          : current.key,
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
          a.key === b.key &&
          a.policy === b.policy &&
          a.sessions.length === b.sessions.length &&
          a.sessions.every(
            (row, index) =>
              row.source === b.sessions[index]?.source &&
              row.session === b.sessions[index]?.session,
          )),
    },
  );
  const positionKey = createMemo(() => {
    const input = scope();
    if (!input) return;
    return JSON.stringify([
      input.key,
      library.parental.viewScope(),
      input.sources.map(({ source, session, snapshot }) => [
        source,
        session?.server,
        session?.account.id,
        snapshot.scannedAt,
        snapshot.catalogueOnDemand?.revision,
      ]),
    ]);
  });
  const resumed = () => {
    const saved = retainedPosition?.();
    return saved?.key === positionKey() ? saved : undefined;
  };
  const sourceQuery = (
    input: {
      query: Record<string, string>;
      composers?: readonly string[];
    },
    source: SourceId,
  ) => {
    const composers = input.composers?.filter((ref) => referenceSource(ref) === source);
    if (input.composers?.length && !composers?.length) return;
    return composers?.length
      ? {
          ...input.query,
          composers: JSON.stringify(composers.map((ref) => engineReference(ref, source))),
        }
      : input.query;
  };
  const histogramReads = showHistogram
    ? (["local", "server"] as const).map((source) => {
        const owner = createMemo(
          () => {
            const session = source === "local" ? library.localSession() : library.serverSession();
            const revision = library.publicSnapshot(source)?.catalogueOnDemand?.revision;
            const policy = library.parental.viewScope();
            return session && revision ? { session, revision, policy } : undefined;
          },
          undefined,
          {
            equals: (a, b) =>
              a === b ||
              (!!a &&
                !!b &&
                a.session === b.session &&
                a.revision === b.revision &&
                a.policy === b.policy),
          },
        );
        const requestKey = createMemo(() => {
          const input = query();
          const filter = showHistogram() && input && sourceQuery(input, source);
          if (!filter || (input && input.source && input.source !== source)) return undefined;
          const { sort: _sort, order: _order, ...criteria } = filter;
          return JSON.stringify(criteria);
        });
        const [settledKey, setSettledKey] = createSignal(requestKey());
        createEffect(() => {
          const key = requestKey();
          if (key === undefined) {
            setSettledKey(undefined);
            return;
          }
          const timer = setTimeout(() => setSettledKey(key), 160);
          onCleanup(() => clearTimeout(timer));
        });
        return createDiagnosticRead(
          () => {
            const selected = owner(),
              key = settledKey();
            return showHistogram() && selected && key !== undefined ? { selected, key } : false;
          },
          async ({ selected, key }, admission): Promise<TrackHistogram | undefined> => {
            const snapshot = library.publicSnapshot(source);
            if (!snapshot || snapshot.catalogueOnDemand?.revision !== selected.revision) return;
            if (
              !(await sourceCapabilities(source, selected.session)).includes(
                "catalogue_browse_histogram_v1",
              ) ||
              !admission.current()
            )
              return;
            const criteria = JSON.parse(key) as Record<string, string>;
            const page = await afterAedeReadContention(
              () =>
                browseCataloguePage(
                  kind,
                  source,
                  selected.session,
                  snapshot,
                  { ...criteria, histogram: "true" },
                  0,
                  1,
                  selected.policy,
                ),
              admission.current,
            );
            return page?.histogram;
          },
          { retainWithin: (request) => request.selected, retainOnError: true },
        );
      })
    : [];
  const histogram = createMemo(() => {
    const confirmed = histogramReads.flatMap((read) => {
      const value = read.current();
      return value ? [value] : [];
    });
    return confirmed.length ? mergeTrackHistograms(confirmed) : undefined;
  });
  const alphabet = createDiagnosticRead(
    () => {
      const input = scope(),
        selected = selection();
      return input && input.alphabet && selected ? { input, selected } : false;
    },
    async ({ input, selected }, admission) => {
      const sources = await Promise.all(
        input.sources
          .map(async ({ source, session, snapshot }) => {
            const query = sourceQuery(input, source);
            if (
              !query ||
              !session ||
              !(await sourceCapabilities(source, session)).includes("catalogue_alphabet_v1") ||
              !admission.current()
            )
              return;
            const page = await afterAedeReadContention(
              () =>
                browseCataloguePage(
                  kind,
                  source,
                  session,
                  snapshot,
                  { ...query, alphabet: "true" },
                  0,
                  1,
                  selected.policy,
                ),
              admission.current,
            );
            return page && { source, total: page.total, landmarks: page.alphabet ?? [] };
          })
          .map((result) => result.catch(() => undefined)),
      );
      return sources.filter((source) => source !== undefined);
    },
  );
  type AlphabetTarget = {
    letter: string;
    entries: { source: SourceId; offset: number; total: number; row?: CatalogueLandmark }[];
  };
  const pageStart = (offset: number) =>
    Math.floor(offset / CATALOGUE_PAGE_SIZE) * CATALOGUE_PAGE_SIZE;
  const landmarks = createMemo(() => {
    const letters = new Map<string, AlphabetTarget>();
    const sources = alphabet.current() ?? [];
    const input = query();
    const reverse = input && input.query.order === "desc";
    for (const { landmarks } of sources) {
      for (const row of landmarks) letters.set(row.letter, { letter: row.letter, entries: [] });
    }
    for (const [letter, target] of letters) {
      for (const { source, total, landmarks } of sources) {
        const row = landmarks.find((row) => row.letter === letter);
        const next = landmarks.filter(
          (row) => row.letter !== "#" && (reverse ? row.letter < letter : row.letter > letter),
        );
        const position = row?.offset ?? Math.min(total, ...next.map((row) => row.offset));
        target.entries.push({
          source,
          total,
          offset:
            row || position < total
              ? pageStart(position)
              : Math.ceil(total / CATALOGUE_PAGE_SIZE) * CATALOGUE_PAGE_SIZE,
          ...(row ? { row } : {}),
        });
      }
    }
    return letters;
  });
  const [anchor, setAnchor] = createSignal<{
    selected: ReturnType<typeof selection>;
    letter: string;
  }>();
  const selectedAnchor = createMemo(() => {
    const value = anchor();
    if (value?.selected === selection() && value) return value;
    const letter = resumed()?.letter;
    return letter ? { selected: selection(), letter } : undefined;
  });
  const activeAnchor = createMemo(() => {
    const chosen = selectedAnchor();
    const target = chosen && landmarks().get(chosen.letter);
    return target && { target, start: Math.max(...target.entries.map(({ offset }) => offset)) };
  });
  const scrolling = () => {
    const input = query();
    return !!input && !!input.scroll;
  };
  // Continuous lists keep the prefix. A landmark there names a row to reveal, not a new window.
  const requestAnchor = () => (scrolling() ? undefined : activeAnchor());
  // A new publication can move the letter in either source, even if the query did not change.
  const awaitingAnchor = () =>
    !scrolling() && !!selectedAnchor() && alphabet.current() === undefined && !alphabet.error();
  const pageForSource = (
    source: SourceId,
    offset: number,
    anchor: ReturnType<typeof activeAnchor>,
  ) => {
    const entry = anchor?.target.entries.find((entry) => entry.source === source);
    return anchor && entry ? entry.offset + offset - anchor.start : offset;
  };
  const [paging, setPaging] = createSignal<{
    selection: ReturnType<typeof selection>;
    offset: number;
  }>();
  const relativeOffset = () => {
    const current = paging();
    return current && current.selection === selection() ? current.offset : (resumed()?.offset ?? 0);
  };
  const offset = () => Math.max(0, (requestAnchor()?.start ?? 0) + relativeOffset());
  const window = createMemo(() => {
    const selected = selection();
    return (
      selected && {
        selected,
        offset: relativeOffset(),
        anchor: scrolling() ? undefined : selectedAnchor(),
      }
    );
  });
  const [progress, setProgress] = createSignal<{
    window: ReturnType<typeof window>;
    rows: readonly CatalogueRow<K>[];
    browse: ReadonlyMap<string, BrowseOrder>;
    total: number;
  }>();
  const progressing = () => (progress()?.window === window() ? progress() : undefined);
  const read = createDiagnosticRead(
    () => {
      const current = scope();
      return current && !awaitingAnchor()
        ? {
            ...current,
            offset: offset(),
            limit: current.scroll ? scrollCatalogueLimit(relativeOffset()) : CATALOGUE_PAGE_SIZE,
            window: window(),
            anchor: requestAnchor(),
          }
        : false;
    },
    async (key, admission) => {
      const readPage = async (
        { source, snapshot, session }: (typeof key.sources)[number],
        offset: number,
        limit: number,
      ): Promise<{
        items: CatalogueRow<K>[];
        total: number;
        browse?: Map<string, BrowseOrder>;
        error?: string;
      }> => {
        try {
          if (!session)
            throw new Error(t("Reconnectez Aède pour consulter les albums et artistes."));
          if (
            kind === "albums" &&
            key.query.view === "genres" &&
            !(await sourceCapabilities(source, session)).includes("catalogue_album_genres_v1")
          )
            throw new Error(
              t("Mettez à jour puis redémarrez Aède pour filtrer les albums par genre."),
            );
          if (!admission.current()) return { items: [], total: 0 };
          const query = sourceQuery(key, source);
          if (!query) return { items: [], total: 0 };
          return await browseCataloguePage(
            kind,
            source,
            session,
            snapshot,
            query,
            offset,
            limit,
            key.window?.selected.policy,
          );
        } catch (failure) {
          return {
            items: [],
            total: 0,
            error: failure instanceof Error ? failure.message : String(failure),
          };
        }
      };
      const sourceOffsets = key.sources.map(({ source }) =>
        pageForSource(source, key.offset, key.anchor),
      );
      const pages = await Promise.all(
        key.sources.map((source, index) => {
          const at = sourceOffsets[index]!;
          // Each source advances from its own landmark; reaching zero in one must not skip earlier pages in another.
          return at < 0
            ? Promise.resolve({
                items: [] as CatalogueRow<K>[],
                total:
                  key.anchor?.target.entries.find((entry) => entry.source === source.source)
                    ?.total ?? 0,
                browse: undefined,
                error: undefined,
              })
            : readPage(source, at, key.limit);
        }),
      );
      const items = pages.flatMap((page) => page.items);
      const browse = new Map(pages.flatMap((page) => [...(page.browse ?? [])]));
      const landing =
        key.anchor?.start === key.offset &&
        key.anchor.target.entries.flatMap(({ source, row }) => {
          if (!row) return [];
          const index = key.sources.findIndex((entry) => entry.source === source);
          const page = pages[index];
          const item = page?.items[row.offset - sourceOffsets[index]!];
          return item && browse.get(item.reference)?.initial === key.anchor?.target.letter
            ? [item.reference]
            : [];
        });
      if (admission.current())
        for (const [index, page] of pages.entries()) {
          const source = key.sources[index]!;
          library.rememberCatalogue(source.source, source.snapshot, kind, page.items);
        }
      const state = {
        items,
        window: key.window,
        browse,
        landing: landing || [],
        alphabetTarget: key.anchor?.target,
        more: pages.some(
          (page, index) => page.total > Math.max(0, sourceOffsets[index]! + key.limit),
        ),
        total: pages.length === 1 ? pages[0]!.total : undefined,
        resultCount: pages.reduce((total, page) => total + page.total, 0),
        error: pages.flatMap((page) => (page.error ? [page.error] : [])).join(" · "),
      };
      if (!key.continuous || !state.more) return state;
      const seen = new Set(items.map((row) => row.reference));
      const publish = () =>
        setProgress({
          window: key.window,
          rows: [...items],
          browse: new Map(browse),
          total: state.resultCount,
        });
      if (admission.current()) publish();
      // Publish sparse intermediate snapshots for large libraries to avoid sorting on every page.
      let nextPublication = CATALOGUE_PAGE_SIZE * 2;
      for (
        let offset = CATALOGUE_PAGE_SIZE;
        offset < Math.max(...pages.map((page) => page.total));
        offset += CATALOGUE_APPEND_SIZE
      ) {
        for (const [index, source] of key.sources.entries()) {
          if (!admission.current()) return state;
          if (offset >= pages[index]!.total) continue;
          const page = await readPage(source, offset, CATALOGUE_APPEND_SIZE);
          if (!admission.current()) return state;
          if (
            page.error ||
            page.total !== pages[index]!.total ||
            page.items.some((row) => seen.has(row.reference))
          ) {
            state.error = [
              state.error,
              "error" in page
                ? page.error || t("Le catalogue a changé ; resynchronisez la bibliothèque.")
                : t("Le catalogue a changé ; resynchronisez la bibliothèque."),
            ]
              .filter(Boolean)
              .join(" · ");
            pages[index] = { items: [], total: 0 };
            continue;
          }
          for (const [reference, order] of page.browse ?? []) browse.set(reference, order);
          for (const row of page.items) {
            seen.add(row.reference);
            items.push(row);
          }
          // Later pages supply navigation metadata; their cards schedule visible artwork.
          library.rememberCatalogue(source.source, source.snapshot, kind, page.items, false);
        }
        if (admission.current() && items.length >= nextPublication) {
          publish();
          nextPublication = items.length * 2;
        }
      }
      return { ...state, more: false };
    },
  );
  const scrollScope = () => (scrolling() ? selection() : undefined);
  const scroll = createCatalogueScroll(
    scrollScope,
    relativeOffset,
    () => {
      const page = read.current();
      return page && !page.error ? page : undefined;
    },
    (previous, next) => {
      const items =
        previous.resultCount === next.resultCount
          ? joinCatalogueRows(previous.items, next.items)
          : undefined;
      return items
        ? { ...next, items, browse: new Map([...previous.browse, ...next.browse]) }
        : undefined;
    },
  );
  const scrollPage = createMemo(() => {
    if (!scrolling()) return;
    const page = scroll.current() ?? read.current();
    const target = activeAnchor()?.target;
    if (!page || !target) return page;
    const landing: string[] = [];
    const start = page.window?.offset ?? 0;
    const end = start + scrollCatalogueLimit(start);
    for (const { source, row } of target.entries) {
      if (!row) continue;
      if (row.offset >= end) return page;
      const item = page.items.filter((item) => referenceSource(item.reference) === source)[
        row.offset
      ];
      if (!item || page.browse.get(item.reference)?.initial !== target.letter) return page;
      landing.push(item.reference);
    }
    return { ...page, landing, alphabetTarget: target };
  });
  const [retained, setRetained] = createSignal<ReturnType<typeof read.current>>();
  const [lastGoodPage, setLastGoodPage] = createSignal<ReturnType<typeof read.current>>();
  createEffect(() => {
    const current = read.current();
    if (current) {
      setProgress(undefined);
      if (!current.error) {
        setRetained(current);
        setLastGoodPage(current);
      }
    }
    if (retained()?.window !== window()) setRetained(undefined);
    if (lastGoodPage()?.window?.selected !== selection()) setLastGoodPage(undefined);
  });
  const setOffset = (value: number) =>
    setPaging({ selection: selection(), offset: value - (requestAnchor()?.start ?? 0) });
  return {
    ...read,
    appendScroll() {
      const page = scroll.current();
      if (!page?.more || page.window?.offset !== relativeOffset() || scroll.error()) return;
      setOffset(offset() + scrollCatalogueLimit(relativeOffset()));
    },
    retryScroll() {
      if (scroll.error()) setPaging({ selection: selection(), offset: 0 });
      else void read.refetch();
    },
    current: () => {
      const current = read.current();
      if (scrolling()) return scrollPage();
      const saved = retained();
      if ((!current || current.error) && saved && saved.window === window()) return saved;
      const partial = progressing();
      return (
        current ??
        (partial
          ? {
              items: partial.rows,
              browse: partial.browse,
              landing: [] as string[],
              alphabetTarget: undefined,
              resultCount: partial.total,
              error: "",
              more: false,
              total: undefined,
              window: partial.window,
            }
          : undefined)
      );
    },
    error: () => scroll.error() || read.current()?.error || read.error(),
    loading: () => read.loading() || awaitingAnchor(),
    pending: () => read.pending() || awaitingAnchor(),
    active: () => !!scope(),
    offset,
    setOffset,
    // Keep a keyboard-operated Cover Flow mounted while the requested letter is loading.
    pageDuringJump: () => {
      const held = lastGoodPage();
      return activeAnchor() &&
        !read.current() &&
        !read.error() &&
        held?.window?.selected === selection()
        ? held
        : undefined;
    },
    position(): CataloguePosition | undefined {
      const key = positionKey(),
        input = query(),
        anchor = selectedAnchor();
      if (key === undefined || !input) return;
      const offset = input.scroll || input.continuous ? 0 : relativeOffset();
      return { key, offset, ...(anchor && { letter: anchor.letter }) };
    },
    availableLetters: () => [...landmarks().keys()],
    histogram,
    jumpToLetter(letter: string) {
      const target = landmarks().get(letter);
      if (!target) return;
      if (selectedAnchor()?.letter !== letter || (!scrolling() && relativeOffset() !== 0))
        batch(() => {
          setAnchor({ selected: selection(), letter });
          if (!scrolling()) setPaging({ selection: selection(), offset: 0 });
        });
      return target;
    },
  };
}

export function createDemandEntity<K extends Kind>(kind: K, reference: () => string | undefined) {
  const library = useLibrary();
  const ref = createMemo(reference);
  const owner = createMemo(() => {
    const value = ref();
    return value ? library.sessionFor(value) : undefined;
  });
  const identity = createMemo(() => {
    const value = ref();
    const session = owner();
    return value && session
      ? { ref: value, session, policy: library.parental.viewScope() }
      : undefined;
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
