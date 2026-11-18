import { t } from "../i18n";
import type { PersonalTrackOrder } from "./personal-sort";
import { createMemo, createSignal, type Accessor } from "solid-js";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { createDiagnosticRead } from "./diagnostic-read";
import { createCatalogueScroll, joinCatalogueRows } from "./catalogue-scroll";
import { parseTrackPage } from "./track-page";
/** Owner/visibility and annotation revisions bind an explicit private track query. */
export interface PersonalTrackScope {
  source: SourceId;
  owner: AccountSession;
  expression: string;
  sort?: PersonalTrackOrder;
  catalogue: string;
  scannedAt?: number | undefined;
  annotations: string;
  continuous?: boolean;
  /** Stable owner, catalogue and query identity for refreshing confirmed Notes after an edit. */
  selection?: object;
}
/** Bounded canonical query pages; replacing the owner or criteria immediately retires rows and paging. */
export function createPersonalTracks(
  scope: Accessor<PersonalTrackScope | undefined>,
  read: (scope: PersonalTrackScope, offset: number) => Promise<unknown>,
) {
  const base = createMemo(scope);
  const pagingKey = (held: PersonalTrackScope) =>
    held.continuous ? held : (held.selection ?? held);
  const [window, setWindow] = createSignal<{ key: object; offset: number }>();
  const offset = () => {
    const held = base();
    const page = window();
    return held && page?.key === pagingKey(held) ? page.offset : 0;
  };
  const retainedWindow = createMemo(
    () => ({ selection: base()?.selection, offset: offset() }),
    undefined,
    { equals: (a, b) => a.selection === b.selection && a.offset === b.offset },
  );
  const active = createMemo(() => {
    const held = base();
    return held ? { base: held, offset: offset(), retained: retainedWindow() } : false;
  });
  let epoch: { base: PersonalTrackScope; scannedAt: number } | undefined;
  const changed = () => new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
  const rows = createDiagnosticRead(
    active,
    async (held, admission) => {
      async function readPage(at: number) {
        const raw = await read(held.base, at);
        if (!admission.current()) return undefined;
        const page = parseTrackPage(raw, at);
        if (
          page.items.some(
            (row) =>
              referenceSource(row.reference) !== held.base.source ||
              (row.release !== null && referenceSource(row.release) !== held.base.source),
          )
        )
          throw new Error(t("La page de pistes ne correspond pas à la source demandée."));
        const expected =
          held.base.scannedAt ?? (epoch?.base === held.base ? epoch.scannedAt : undefined);
        if (expected !== undefined && page.scannedAt !== expected) throw changed();
        epoch = { base: held.base, scannedAt: page.scannedAt };
        return { ...page, offset: at };
      }

      const first = await readPage(held.offset);
      if (!first) return undefined;
      // An edit can remove the last window without changing the catalogue scan.
      if (held.offset > 0 && held.offset >= first.total) {
        setWindow({ key: pagingKey(held.base), offset: 0 });
        return undefined;
      }
      if (held.offset || !held.base.selection || !held.base.continuous) return first;

      // Revalidate the already visible prefix as a unit so the scroller never shrinks to page one.
      const last = scroll.current()?.offset ?? 0;
      if (last === 0) return first;
      const items = [...first.items];
      const references = new Set(items.map((row) => row.reference));
      let offset = 0;
      for (let at = 50; at <= last && at < first.total; at += 50) {
        const next = await readPage(at);
        if (!next) return undefined;
        if (next.total !== first.total || next.revision !== first.revision) throw changed();
        for (const row of next.items) {
          if (references.has(row.reference)) throw changed();
          references.add(row.reference);
          items.push(row);
        }
        offset = at;
      }
      return { ...first, items, offset };
    },
    { retainWithin: (held) => (held.retained.selection ? held.retained : held) },
  );
  const scroll = createCatalogueScroll(
    () => {
      const held = base();
      return held?.continuous ? (held.selection ?? held) : undefined;
    },
    offset,
    rows.current,
    (previous, next) => {
      if (previous.total !== next.total || previous.revision !== next.revision) return;
      const items = joinCatalogueRows(previous.items, next.items);
      return items && { ...next, items };
    },
  );
  const current = () => {
    if (base()?.selection && offset() === 0 && rows.error()) return rows.current();
    return scroll.current() ?? rows.current();
  };
  const more = () => {
    const page = current();
    return !!page && page.total > page.offset + 50;
  };
  return {
    items: () => current()?.items ?? [],
    total: () => current()?.total ?? 0,
    pending: rows.pending,
    more,
    append() {
      const held = base();
      const page = current();
      if (held?.continuous && page && more() && !rows.pending() && !rows.error() && !scroll.error())
        setWindow({ key: pagingKey(held), offset: page.offset + 50 });
    },
    error: () => scroll.error() || rows.error(),
    refresh() {
      const held = base();
      if (held && scroll.error()) setWindow({ key: pagingKey(held), offset: 0 });
      else return rows.refetch();
    },
    offset,
    setOffset(value: number) {
      const held = base();
      if (held && Number.isSafeInteger(value) && value >= 0)
        setWindow({ key: pagingKey(held), offset: value });
    },
  };
}
