import { createEffect, createMemo, createSignal, onCleanup, type Accessor } from "solid-js";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { sourceCapabilities } from "./album-visibility";
import { requestAede } from "../platform/desktop";
import { parseListenLater, type ListenLaterSnapshot } from "./listen-later-model";
import { t } from "../i18n";
/** One library-owned source/account coordinator, shared by every cover and Home. */
export function createListenLater(options: {
  session: (source: SourceId) => AccountSession | undefined;
  checkpoint: Accessor<string>;
  failure: (error: string) => void;
}) {
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const checkpoint = createMemo(options.checkpoint);
  const sources = (["local", "server"] as const).map((source) => {
    const scope = createMemo(() => {
      const owner = options.session(source);
      return owner ? { owner, source } : undefined;
    });
    type Scope = NonNullable<ReturnType<typeof scope>>;
    const [value, setValue] = createSignal<{
      scope: Scope;
      data: ListenLaterSnapshot;
      supported: boolean;
      error: string;
    }>();
    const [pending, setPending] = createSignal<{ scope: Scope; count: number }>();
    let tail: Promise<unknown> = Promise.resolve();
    const current = (held: Scope) => !disposed && scope() === held;
    async function request(reference?: string, selected?: boolean) {
      const held = scope();
      if (!held || disposed) return;
      setPending((old) => ({ scope: held, count: old?.scope === held ? old.count + 1 : 1 }));
      const result = tail
        .catch(() => {})
        .then(async () => {
          if (!current(held)) return;
          try {
            const caps = await sourceCapabilities(source, held.owner);
            if (!current(held)) return;
            if (!caps.includes("listen_later_v1")) {
              setValue({
                scope: held,
                data: { items: [], artists: [] },
                supported: false,
                error: "",
              });
              return;
            }
            const raw = await requestAede(
              "/api/me/v1/listen-later",
              {},
              reference ? "POST" : "GET",
              reference ? { reference, selected } : null,
              source,
              held.owner,
            );
            if (current(held))
              setValue({
                scope: held,
                data: parseListenLater(raw, source),
                supported: true,
                error: "",
              });
          } catch (failure) {
            if (!current(held)) return;
            const error = failure instanceof Error ? failure.message : String(failure);
            const old = value();
            setValue({
              scope: held,
              data: old?.scope === held ? old.data : { items: [], artists: [] },
              supported: old?.scope === held && old.supported,
              error,
            });
            if (reference) options.failure(error);
          }
        })
        .finally(() => {
          setPending((old) =>
            old?.scope === held ? { ...old, count: Math.max(0, old.count - 1) } : old,
          );
        });
      tail = result;
      return result;
    }
    createEffect(() => {
      scope();
      tail = Promise.resolve();
    });
    createEffect(() => {
      scope();
      checkpoint();
      void request();
    });
    const admitted = () => (value()?.scope === scope() ? value() : undefined);
    return {
      source,
      scope,
      read: () => request(),
      admitted,
      busy: () => pending()?.scope === scope() && Number(pending()?.count) > 0,
      toggle: async (reference: string, selected: boolean) => request(reference, selected),
    };
  });
  const service = (reference: string) =>
    sources.find((row) => row.source === referenceSource(reference))!;
  function state(reference: string): boolean | "mixed" | undefined {
    const value = service(reference).admitted();
    if (!value?.supported) return undefined;
    if (reference.startsWith("artist:")) {
      const row = value.data.artists.find((row) => row.reference === reference);
      return row?.partial ? "mixed" : (row?.selected ?? false);
    }
    return value.data.items.some((row) => row.reference === reference);
  }
  return {
    state,
    canEdit: (reference: string) =>
      !!service(reference).scope() &&
      service(reference).scope()!.owner.account.role !== "auditor" &&
      state(reference) !== undefined,
    busy: (reference: string) => service(reference).busy(),
    error: (source: SourceId) =>
      sources.find((row) => row.source === source)?.admitted()?.error ?? "",
    supported: (source: SourceId) =>
      sources.find((row) => row.source === source)?.admitted()?.supported ?? false,
    items: (source: SourceId) =>
      sources.find((row) => row.source === source)?.admitted()?.data.items ?? [],
    loading: (source: SourceId) => sources.find((row) => row.source === source)?.busy() ?? false,
    refresh: (source?: SourceId) =>
      Promise.all(
        sources.filter((row) => !source || row.source === source).map((row) => row.read()),
      ),
    toggle: async (reference: string) => {
      const value = state(reference);
      if (
        value === undefined ||
        service(reference).scope()?.owner.account.role === "auditor" ||
        service(reference).busy()
      )
        return;
      await service(reference).toggle(reference, value !== true);
    },
    remove: async (reference: string) => {
      if (
        state(reference) === undefined ||
        service(reference).scope()?.owner.account.role === "auditor" ||
        service(reference).busy()
      )
        return;
      await service(reference).toggle(reference, false);
    },
    hint: (reference: string) =>
      state(reference) === undefined ? t("Mettez à jour Aède pour À écouter plus tard.") : "",
  };
}
