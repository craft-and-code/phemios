import { t } from "../i18n";
import type { PersonalTrackOrder } from "./personal-sort";
import { createMemo, createSignal, type Accessor } from "solid-js";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { createDiagnosticRead } from "./diagnostic-read";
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
}
/** Bounded canonical query pages; replacing the owner or criteria immediately retires rows and paging. */
export function createPersonalTracks(
  scope: Accessor<PersonalTrackScope | undefined>,
  read: (scope: PersonalTrackScope, offset: number) => Promise<unknown>,
) {
  const base = createMemo(scope);
  const [window, setWindow] = createSignal<{ base: PersonalTrackScope; offset: number }>();
  const offset = () => (window()?.base === base() ? window()!.offset : 0);
  const active = createMemo(() => {
    const held = base();
    return held ? { base: held, offset: offset() } : false;
  });
  let epoch: { base: PersonalTrackScope; scannedAt: number } | undefined;
  const rows = createDiagnosticRead(active, async (held, admission) => {
    const raw = await read(held.base, held.offset);
    if (!admission.current()) return undefined;
    const page = parseTrackPage(raw, held.offset);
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
    if (expected !== undefined && page.scannedAt !== expected)
      throw new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
    epoch = { base: held.base, scannedAt: page.scannedAt };
    // A remote annotation edit can remove the last window without changing the scan.
    if (held.offset > 0 && held.offset >= page.total) {
      setWindow({ base: held.base, offset: 0 });
      return undefined;
    }
    return page;
  });
  return {
    items: () => rows.current()?.items ?? [],
    total: () => rows.current()?.total ?? 0,
    pending: rows.pending,
    error: rows.error,
    refresh: rows.refetch,
    offset,
    setOffset(value: number) {
      const held = base();
      if (held && Number.isSafeInteger(value) && value >= 0)
        setWindow({ base: held, offset: value });
    },
  };
}
