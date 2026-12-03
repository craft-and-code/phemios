import type { PersonalSortMode } from "../library/personal-sort";
import type { PersonalKind } from "../library/personal-items";
import { createEffect, createSignal, on, type Accessor } from "solid-js";
import { locale, type Language } from "../i18n";
import { initialCoverageSort, type CoverageSort } from "../library/coverage-sort";
import type { Severity } from "../library/doctor";
import type { M3UKind } from "../library/m3u-files";
import type { FilterScope } from "./scoped-filters";
import type { CatalogPresentation } from "./catalog-presentation";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { createCoverPosition } from "../visualizer/cover-position";

/** Presentation values only: no account data, selected entities, drafts or pending operations. */
export interface ViewControls {
  searchKind: "all" | import("../library/global-search").SearchKind;
  searchSource: "all" | "local" | "server";
  searchExternal: boolean;
  catalogReverse: Partial<Record<FilterScope, boolean>>;
  albumsByDate: boolean;
  albumsDateDescending: boolean;
  labelsSort: "name" | "albums";
  labelsDescending: boolean;
  labelAlbumsReverse: boolean;
  favouritesKind: PersonalKind;
  favouritesReverse: boolean;
  favouritesSort: PersonalSortMode;
  favouritesCompact: boolean;
  collectionsReverse: boolean;
  collectionsKind: import("../library/collection-kind-filter").CollectionKindFilter;
  collectionsCompact: boolean;
  historySize: number;
  ratedKind: PersonalKind;
  ratedReverse: boolean;
  ratedSort: PersonalSortMode;
  ratedCompact: boolean;
  ratedMinimum: number;
  ratedMaximum: number;
  tagsReverse: boolean;
  tagsSort: PersonalSortMode;
  tagsCompact: boolean;
  analysisSort: CoverageSort;
  doctorSeverity: Severity | "";
  encyclopediaMode: "reference" | "search" | "saved";
  encyclopediaLanguage: Language;
  encyclopediaCategory: string;
  relationsMode: "summary" | "map";
  m3uKind: M3UKind;
  playbackQueue: boolean;
  ordinaryLyrics: boolean;
  floatingLyrics: boolean;
}

export function createCollectionDisplay(compact: boolean) {
  const [presentation, setPresentation] = createSignal<CatalogPresentation>(
      compact ? "list" : "grid",
    ),
    [reverse, setReverse] = createSignal(false);
  return { presentation, setPresentation, reverse, setReverse, position: createCoverPosition() };
}

export type CollectionDisplay = ReturnType<typeof createCollectionDisplay>;

/** One App owns this memory; leaving a page retains choices, closing the App discards them. */
export function createViewSession() {
  const [values, setValues] = createSignal<ViewControls>({
    searchKind: "all",
    searchSource: "all",
    searchExternal: false,
    catalogReverse: {},
    albumsByDate: false,
    albumsDateDescending: false,
    labelsSort: "name",
    labelsDescending: false,
    labelAlbumsReverse: false,
    favouritesKind: "all",
    favouritesReverse: false,
    favouritesSort: "added",
    favouritesCompact: false,
    collectionsReverse: false,
    collectionsKind: "all",
    collectionsCompact: false,
    historySize: 50,
    ratedKind: "all",
    ratedReverse: false,
    ratedSort: "added",
    ratedCompact: false,
    ratedMinimum: 1,
    ratedMaximum: 5,
    tagsReverse: false,
    tagsSort: "added",
    tagsCompact: false,
    analysisSort: { ...initialCoverageSort },
    doctorSeverity: "",
    encyclopediaMode: "reference",
    encyclopediaLanguage: locale(),
    encyclopediaCategory: "",
    relationsMode: "summary",
    m3uKind: "files",
    playbackQueue: false,
    ordinaryLyrics: true,
    floatingLyrics: true,
  });
  const playbackScroll = createSignal({ reference: "", progress: 0 });
  const playbackOrbit = createSignal<readonly [number, number]>([0, 0]);
  const collections = new WeakMap<AccountSession, Map<string, CollectionDisplay>>();
  return {
    playbackOrbit,
    playbackScroll,
    collectionDisplay(owner: AccountSession, source: SourceId, id: string, compact: boolean) {
      let layouts = collections.get(owner);
      if (!layouts) {
        layouts = new Map();
        collections.set(owner, layouts);
      }
      const key = `${source}:${id}`;
      const display = layouts.get(key) ?? createCollectionDisplay(compact);
      layouts.delete(key);
      layouts.set(key, display);
      if (layouts.size > 128) layouts.delete(layouts.keys().next().value!);
      return display;
    },
    control<K extends keyof ViewControls>(key: K) {
      type Value = ViewControls[K];
      const read = () => values()[key];
      const write = (next: Value | ((previous: Value) => Value)): Value => {
        const value = typeof next === "function" ? next(read()) : next;
        setValues((previous) => ({ ...previous, [key]: value }));
        return value;
      };
      return [read, write] as const;
    },
  };
}

/** Each newly authenticated login owns fresh shell state; selecting an existing source does not. */
export function createLoginViews(session: Accessor<AccountSession | undefined>) {
  const seen = new WeakSet<AccountSession>();
  const [lifetime, setLifetime] = createSignal({ fresh: false });
  createEffect(
    on(session, (owner) => {
      if (!owner || seen.has(owner)) return;
      seen.add(owner);
      setLifetime({ fresh: true });
    }),
  );
  return lifetime;
}
