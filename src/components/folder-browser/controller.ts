import { batch, createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { admitPage, type DirectoryRef, type FolderPage, type FolderProvider } from "./model";
/** One cancelable read generation per owner/provider. Failed reads preserve the confirmed folder. */
export function createFolderController(
  provider: () => FolderProvider,
  scope: () => unknown,
  initial: () => DirectoryRef | undefined,
) {
  const [page, setPage] = createSignal<FolderPage>();
  const [refreshVersion, setRefreshVersion] = createSignal(0);
  const [denied, setDenied] = createSignal<DirectoryRef>();
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const [history, setHistory] = createSignal<readonly DirectoryRef[]>([]),
    [index, setIndex] = createSignal(-1);
  let generation = 0,
    abort: AbortController | undefined,
    disposed = false;
  let last: { target: DirectoryRef; mode: "push" | "replace" | "more"; at?: number } | undefined;
  let cursors = new Set<string>();
  async function load(
    target: DirectoryRef,
    mode: "push" | "replace" | "more" = "push",
    at?: number,
  ) {
    abort?.abort();
    abort = new AbortController();
    const signal = abort.signal;
    const ticket = ++generation,
      heldProvider = provider(),
      heldScope = scope(),
      previous = page();
    last = { target, mode, ...(at !== undefined ? { at } : {}) };
    setDenied(undefined);
    setBusy(true);
    setError("");
    const current = () =>
      !disposed && ticket === generation && heldProvider === provider() && heldScope === scope();
    try {
      const cursor = mode === "more" ? (previous?.nextCursor ?? null) : null;
      if (mode === "more" && (!previous || !cursor || cursors.has(cursor)))
        throw Error("Pagination répétée ou indisponible.");
      const next = await heldProvider.list(target.rootId, target.id, cursor, signal);
      if (!current() || signal.aborted) return;
      admitPage(next, target.rootId, target.id, mode === "more" ? previous : undefined);
      if (
        next.nextCursor !== null &&
        (next.nextCursor === cursor || (mode === "more" && cursors.has(next.nextCursor)))
      )
        throw Error("Pagination répétée.");
      if (mode === "more") {
        if (cursor) cursors.add(cursor);
        setPage({ ...next, entries: [...(previous?.entries ?? []), ...next.entries] });
      } else {
        cursors = new Set();
        batch(() => {
          setPage(next);
          // File bytes may change without changing the listing revision or visible metadata.
          if (mode === "replace" && at === undefined) setRefreshVersion((version) => version + 1);
        });
        if (at !== undefined) setIndex(at);
        else if (
          mode === "push" &&
          (history()[index()]?.id !== target.id || history()[index()]?.rootId !== target.rootId)
        ) {
          const values = [...history().slice(0, index() + 1), target].slice(-100);
          setHistory(values);
          setIndex(values.length - 1);
        }
      }
    } catch (failure) {
      if (current() && !signal.aborted)
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  createEffect(() => {
    provider();
    scope();
    const first = initial();
    generation++;
    abort?.abort();
    setPage(undefined);
    setDenied(undefined);
    setHistory([]);
    setIndex(-1);
    setBusy(false);
    setError("");
    last = undefined;
    cursors = new Set();
    if (first) void untrack(() => load(first));
  });
  onCleanup(() => {
    disposed = true;
    generation++;
    abort?.abort();
  });
  const go = (offset: number) => {
    const at = index() + offset,
      target = history()[at];
    if (target) void load(target, "replace", at);
  };
  return {
    page,
    refreshVersion,
    denied,
    busy,
    error,
    canBack: () => index() > 0,
    canForward: () => index() < history().length - 1,
    navigate: (target: DirectoryRef) => {
      if ("readable" in target && target.readable === false) {
        setError("");
        setDenied(target);
        return;
      }
      void load(target);
    },
    back: () => go(-1),
    forward: () => go(1),
    up: () => {
      const target = page()?.location.trail.at(-2);
      if (target) void load(target);
    },
    refresh: () => {
      const target = page()?.location;
      if (target) void load(target, "replace");
    },
    more: () => {
      const target = page()?.location;
      if (target && !busy() && page()?.nextCursor) void load(target, "more");
    },
    retry: () => {
      if (last) void load(last.target, last.mode, last.at);
    },
    cancel: () => {
      generation++;
      abort?.abort();
      setBusy(false);
      setError("Chargement annulé.");
    },
  };
}
