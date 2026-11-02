import { t } from "../i18n";
import { createMemo, createSignal, type Accessor } from "solid-js";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { createDiagnosticRead } from "./diagnostic-read";
import { parseTrackPage } from "./track-page";
/** Owner/visibility and annotation revisions bind an explicit private track query. */
export interface RatedTrackScope {
  source: SourceId;
  owner: AccountSession;
  expression: string;
  catalogue: string;
  scannedAt?: number | undefined;
  annotations: string;
}
/** Bounded canonical query pages; replacing the owner or criteria immediately retires rows and paging. */
export function createRatedTracks(
  scope: Accessor<RatedTrackScope | undefined>,
  read: (scope: RatedTrackScope, offset: number) => Promise<unknown>,
) {
  const base = createMemo(scope);
  const [window, setWindow] = createSignal<{ base: RatedTrackScope; offset: number }>();
  const offset = () => (window()?.base === base() ? window()!.offset : 0);
  const active = createMemo(() => {
    const held = base();
    return held ? { base: held, offset: offset() } : false;
  });
  let epoch: { base: RatedTrackScope; scannedAt: number } | undefined;
  const rows = createDiagnosticRead(active, async (held, admission) => {
    const raw = await read(held.base, held.offset);
    if (!admission.current()) return undefined;
    const page = parseTrackPage(raw, held.offset);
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
