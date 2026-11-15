import { createDiagnosticRead } from "./diagnostic-read";
import { createEffect, createSignal, createMemo, on, onCleanup, type Accessor } from "solid-js";
import { t } from "../i18n";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { parseM3UDetail, parseM3UPage, type M3UKind, type M3URow } from "./m3u-files";
export interface M3UScope {
  session: AccountSession;
  source: SourceId;
  kind: M3UKind;
  offset: number;
  query: string;
}
type Request = (
  path: string,
  query: Record<string, string>,
  source: SourceId,
  owner: AccountSession,
) => Promise<unknown>;
function same(a: M3UScope | undefined, b: M3UScope | undefined) {
  return (
    !!a &&
    !!b &&
    a.session === b.session &&
    a.source === b.source &&
    a.kind === b.kind &&
    a.offset === b.offset &&
    a.query === b.query
  );
}
/** Draft edits never enumerate files; account/source replacement retires their query and page immediately. */
export function createM3UFilter(owner: Accessor<unknown>, initial = "") {
  const [saved, setSaved] = createSignal({
    owner: owner(),
    query: initial,
    draft: initial,
    offset: 0,
  });
  createEffect(
    on(owner, () => setSaved({ owner: owner(), query: "", draft: "", offset: 0 }), { defer: true }),
  );
  const values = () =>
    saved().owner === owner() ? saved() : { owner: owner(), query: "", draft: "", offset: 0 };
  return {
    query: createMemo(() => values().query),
    draft: createMemo(() => values().draft),
    offset: createMemo(() => values().offset),
    setQuery: (query: string) => setSaved({ ...values(), query }),
    setDraft: (draft: string) => setSaved({ ...values(), draft }),
    setOffset: (offset: number) => setSaved({ ...values(), offset }),
  };
}
/** Resolved failures keep recovery controls mounted; owner/category/page changes hide retained details immediately. */
export function createM3UBrowser(scope: Accessor<M3UScope | undefined>, request: Request) {
  let disposed = false;
  onCleanup(() => {
    disposed = true;
    capability = undefined;
  });
  const [selection, setSelection] = createSignal<{ scope: M3UScope; id: string }>();
  let capability:
    | {
        session: AccountSession;
        source: SourceId;
        promise: Promise<{ files: boolean; artwork: boolean }>;
      }
    | undefined;
  function supported(input: M3UScope) {
    if (capability?.session !== input.session || capability.source !== input.source) {
      const promise = request("/api/v1/status", {}, input.source, input.session).then((value) => {
        const raw = value as { capabilities?: unknown };
        const capabilities = Array.isArray(raw?.capabilities) ? raw.capabilities : [];
        return {
          files: capabilities.includes("library_m3u_files"),
          artwork: capabilities.includes("m3u_artwork_v1"),
        };
      });
      const retained = { session: input.session, source: input.source, promise };
      capability = retained;
      void promise.catch(() => {
        if (capability === retained) capability = undefined;
      });
    }
    return capability.promise;
  }
  const path = (kind: M3UKind) => (kind === "files" ? "/api/me/v1/m3u-files" : "/api/me/v1/m3u");
  const pages = createDiagnosticRead(
    () => scope() ?? false,
    async (input, admission) => {
      try {
        const modern = await supported(input);
        if (disposed || !admission.current() || !same(input, scope())) return { input };
        if (!modern.files && (input.kind === "files" || input.query))
          throw Error(
            t(
              "Mettez à jour puis redémarrez Aède pour parcourir les fichiers M3U de vos dossiers.",
            ),
          );
        const data = parseM3UPage(
          await request(
            path(input.kind),
            {
              offset: String(input.offset),
              limit: "50",
              ...(modern.artwork ? { artwork: "true" } : {}),
              ...(input.query ? { q: input.query } : {}),
            },
            input.source,
            input.session,
          ),
          input.offset,
          input.kind,
          input.source,
        );
        return { input, data, artworkSupported: modern.artwork };
      } catch (failure) {
        return { input, error: String(failure) };
      }
    },
  );
  const currentPage = () =>
    !disposed && same(pages.current()?.input, scope()) ? pages.current() : undefined;
  createEffect(on(scope, () => setSelection(undefined), { defer: true }));
  createEffect(() => {
    const page = currentPage()?.data;
    const held = selection();
    if (page && held && same(held.scope, scope()) && !page.items.some((row) => row.id === held.id))
      setSelection(undefined);
  });
  const activeSelection = () =>
    !disposed && same(selection()?.scope, scope()) ? selection() : undefined;
  async function loadFile(input: M3UScope, id: string) {
    const file = parseM3UDetail(
      await request(`${path(input.kind)}/${id}`, {}, input.source, input.session),
      id,
      input.kind,
    );
    return { ...file, source: input.source };
  }
  const actions = createMemo(() => ({
    scope: scope(),
    page: currentPage()?.data,
    selection: activeSelection(),
  }));
  const captureRow = (input: M3UScope, row: M3URow) => {
    const held = actions();
    return () =>
      !disposed &&
      input === held.scope &&
      held === actions() &&
      held.page?.items.includes(row) === true &&
      (!held.selection || held.selection.id === row.id);
  };
  const details = createDiagnosticRead(
    () => activeSelection() ?? false,
    async (input) => {
      try {
        return { input, file: await loadFile(input.scope, input.id) };
      } catch (failure) {
        return { input, error: String(failure) };
      }
    },
  );
  const currentDetail = () =>
    details.current()?.input === activeSelection() ? details.current() : undefined;
  return {
    page: () => currentPage()?.data,
    recoveryOffset: () => {
      const page = currentPage();
      const data = page?.data,
        offset = page?.input.offset ?? 0;
      if (data && offset > 0 && offset >= data.total)
        return Math.floor(Math.max(0, data.total - 1) / 50) * 50;
      return undefined;
    },
    artworkSupported: () => currentPage()?.artworkSupported,
    error: () => currentPage()?.error ?? "",
    loading: () => !disposed && !!scope() && pages.loading() && !currentPage()?.data,
    refreshing: () => !disposed && !!scope() && pages.loading(),
    selected: () => activeSelection()?.id ?? "",
    select: (id: string) => {
      const input = scope();
      if (!disposed && input && currentPage()?.data?.items.some((row) => row.id === id))
        setSelection({ scope: input, id });
    },
    clearSelection: () => setSelection(undefined),
    selectedRow: () => currentPage()?.data?.items.find((row) => row.id === activeSelection()?.id),
    actions,
    captureRow,
    /** Native publication fetches the original itself. Web can reuse a confirmed preview. */
    async fileForDownload(input: M3UScope, row: M3URow, native: boolean) {
      const current = captureRow(input, row);
      if (!current()) return undefined;
      if (native) return { id: row.id, source: input.source };
      const preview = currentDetail()?.file;
      const file = preview?.id === row.id ? preview : await loadFile(input, row.id);
      return current() ? file : undefined;
    },
    detail: () => currentDetail()?.file,
    detailError: () => currentDetail()?.error ?? "",
    detailLoading: () => !!activeSelection() && details.loading(),
    /** A delayed download may acknowledge only the exact selection that started it. */
    captureFile(input: M3UScope, id: string) {
      const held = activeSelection();
      return () =>
        !disposed &&
        input === scope() &&
        held !== undefined &&
        held === activeSelection() &&
        held.id === id;
    },
    refetch: () => {
      capability = undefined;
      return pages.refetch();
    },
    retryDetail: details.refetch,
    pending: () => pages.pending() || details.pending(),
    cancel() {
      pages.cancel();
      details.cancel();
    },
  };
}
