import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { sourceCapabilities } from "./album-visibility";
import { afterAedeReadContention } from "./aede-read-contention";
import { errorMessage, retryAedeReadOnRecovery } from "./aede-availability";
import { requestAede } from "../platform/desktop";
import { parseListenLater, type ListenLaterSnapshot } from "./listen-later-model";
import { t } from "../i18n";
import { validCollectionId } from "../navigation/collection-menu";
const clearCapability = "listen_later_clear_v1";
const labelCapability = "listen_later_label_v1";
type CollectionUpdate = { collection_id: string; revision: string; selected: boolean };
type Update = { reference: string; selected: boolean } | CollectionUpdate | { clear: true };
/** One library-owned source/account coordinator, shared by every cover and Home. */
export function createListenLater(options: {
  session: (source: SourceId) => AccountSession | undefined;
  checkpoint: (source: SourceId) => string;
  publication: (source: SourceId, owner: AccountSession) => string | number | undefined;
  failure: (error: string) => void;
}) {
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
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
      clearSupported: boolean;
      labelSupported: boolean;
      error: string;
    }>();
    const [pending, setPending] = createSignal<{ scope: Scope; count: number }>();
    const publication = createMemo(() => {
      const held = scope();
      return held && options.publication(source, held.owner);
    });
    const trigger = createMemo(() => {
      const revision = publication();
      if (revision !== undefined) return `${revision}:${options.checkpoint(source)}`;
    });
    let tail: Promise<unknown> = Promise.resolve();
    let tailScope: Scope | undefined;
    let inFlight: { scope: Scope; trigger: string; result: Promise<boolean> } | undefined;
    const current = (held: Scope) => !disposed && scope() === held;
    function request(update?: Update, report = options.failure) {
      const clearing = !!update && "clear" in update;
      const held = scope(),
        revision = trigger();
      if (!held || revision === undefined || disposed) return;
      if (tailScope !== held) {
        tailScope = held;
        tail = Promise.resolve();
        inFlight = undefined;
      }
      if (!update && inFlight?.scope === held && inFlight.trigger === revision)
        return inFlight.result;
      const started = () =>
        current(held) && publication() !== undefined && (!!update || trigger() === revision);
      setPending((old) => ({ scope: held, count: old?.scope === held ? old.count + 1 : 1 }));
      const result = tail
        .catch(() => {})
        .then(async () => {
          if (!started()) return false;
          try {
            const caps = await afterAedeReadContention(
              () => sourceCapabilities(source, held.owner),
              started,
            );
            if (!caps || !started()) return false;
            const clearSupported = caps.includes(clearCapability);
            const labelSupported = caps.includes(labelCapability);
            if (
              update &&
              "reference" in update &&
              update.reference.startsWith("label:") &&
              !labelSupported
            )
              throw Error(t("Mettez à jour Aède pour À écouter plus tard."));
            if (clearing && !clearSupported)
              throw Error(t("Mettez à jour Aède pour vider la liste À écouter plus tard."));
            if (
              update &&
              "collection_id" in update &&
              (!caps.includes("listen_later_v1") || !caps.includes("collection_cover_actions_v1"))
            )
              throw Error(t("Mettez à jour Aède pour les actions sur les collections."));
            if (!caps.includes("listen_later_v1")) {
              setValue({
                scope: held,
                data: { items: [], artists: [] },
                supported: false,
                clearSupported: false,
                labelSupported: false,
                error: "",
              });
              return false;
            }
            const read = () =>
              requestAede(
                "/api/me/v1/listen-later",
                {},
                update ? "POST" : "GET",
                update ?? null,
                source,
                held.owner,
              );
            const raw = update ? await read() : await afterAedeReadContention(read, started);
            if (!started()) return false;
            const previous = value();
            const data = parseListenLater(
              raw,
              source,
              previous?.scope === held ? previous.data.items : undefined,
            );
            if (clearing && (data.items.length || data.artists.length || data.labels?.length))
              throw Error(t("Liste À écouter plus tard Aède invalide."));
            setValue({
              scope: held,
              data,
              supported: true,
              clearSupported,
              labelSupported,
              error: "",
            });
            return true;
          } catch (failure) {
            if (!started()) return false;
            const error = errorMessage(failure);
            const old = value();
            setValue({
              scope: held,
              data: old?.scope === held ? old.data : { items: [], artists: [] },
              supported: old?.scope === held && old.supported,
              clearSupported: old?.scope === held && old.clearSupported,
              labelSupported: old?.scope === held && old.labelSupported,
              error,
            });
            if (update && !clearing) report(error);
            return false;
          }
        })
        .finally(() => {
          if (inFlight?.result === result) inFlight = undefined;
          setPending((old) =>
            old?.scope === held ? { ...old, count: Math.max(0, old.count - 1) } : old,
          );
        });
      if (!update) inFlight = { scope: held, trigger: revision, result };
      tail = result;
      return result;
    }
    createEffect(() => {
      scope();
      trigger();
      void request();
    });
    const admitted = () =>
      value()?.scope === scope() && publication() !== undefined ? value() : undefined;
    retryAedeReadOnRecovery(
      () => admitted()?.error,
      () => {
        if (pending()?.scope !== scope() || pending()?.count === 0) return request();
      },
    );
    const selections = createMemo(() => {
      const data = admitted()?.data;
      return {
        items: new Set(data?.items.map((row) => row.reference)),
        groups: new Map(
          [...(data?.artists ?? []), ...(data?.labels ?? [])].map((row) => [row.reference, row]),
        ),
      };
    });
    const writable = () => publication() !== undefined && scope()?.owner.account.role !== "auditor";
    const busy = () => pending()?.scope === scope() && Number(pending()?.count) > 0;
    const canClear = () => writable() && !!admitted()?.clearSupported;
    const canSetCollection = (owner: AccountSession) => scope()?.owner === owner && writable();
    return {
      source,
      scope,
      read: () => request(),
      admitted,
      selections,
      busy,
      waiting: () => !!scope() && publication() === undefined,
      writable,
      canClear,
      canSetCollection,
      setCollection: async (
        owner: AccountSession,
        update: CollectionUpdate,
        report?: (error: string) => void,
      ) => {
        if (!canSetCollection(owner)) return false;
        if (!validCollectionId(update.collection_id) || !/^[a-f0-9]{32}$/.test(update.revision)) {
          (report ?? options.failure)(t("Collection Aède invalide."));
          return false;
        }
        return (await request(update, report)) ?? false;
      },
      clear: async () => {
        if (!canClear() || busy() || !admitted()?.data.items.length) return false;
        return (await request({ clear: true })) ?? false;
      },
      toggle: async (reference: string, selected: boolean) => request({ reference, selected }),
    };
  });
  const bySource = (source: SourceId) => sources.find((row) => row.source === source)!;
  const service = (reference: string) => bySource(referenceSource(reference));
  function state(reference: string): boolean | "mixed" | undefined {
    const value = service(reference).admitted();
    if (!value?.supported) return undefined;
    const label = reference.startsWith("label:");
    if (label && !value.labelSupported) return undefined;
    const { items, groups } = service(reference).selections();
    if (label || reference.startsWith("artist:")) {
      const row = groups.get(reference);
      return row?.partial ? "mixed" : (row?.selected ?? false);
    }
    return items.has(reference);
  }
  return {
    state,
    canClear: (source: SourceId) => bySource(source).canClear(),
    clear: (source: SourceId) => bySource(source).clear(),
    canSetCollection: (source: SourceId, owner: AccountSession) =>
      bySource(source).canSetCollection(owner),
    setCollection: (
      source: SourceId,
      owner: AccountSession,
      update: CollectionUpdate,
      report?: (error: string) => void,
    ) => bySource(source).setCollection(owner, update, report),
    canEdit: (reference: string) => service(reference).writable() && state(reference) !== undefined,
    busy: (reference: string) => service(reference).busy(),
    error: (source: SourceId) =>
      sources.find((row) => row.source === source)?.admitted()?.error ?? "",
    supported: (source: SourceId) =>
      sources.find((row) => row.source === source)?.admitted()?.supported ?? false,
    items: (source: SourceId) =>
      sources.find((row) => row.source === source)?.admitted()?.data.items ?? [],
    waiting: (source: SourceId) => sources.find((row) => row.source === source)?.waiting() ?? false,
    loading: (source: SourceId) => sources.find((row) => row.source === source)?.busy() ?? false,
    refresh: (source?: SourceId) =>
      Promise.all(
        sources.filter((row) => !source || row.source === source).map((row) => row.read()),
      ),
    toggle: async (reference: string) => {
      const value = state(reference);
      if (value === undefined || !service(reference).writable() || service(reference).busy())
        return;
      await service(reference).toggle(reference, value !== true);
    },
    remove: async (reference: string) => {
      if (
        state(reference) === undefined ||
        !service(reference).writable() ||
        service(reference).busy()
      )
        return;
      await service(reference).toggle(reference, false);
    },
    hint: (reference: string) =>
      state(reference) === undefined ? t("Mettez à jour Aède pour À écouter plus tard.") : "",
  };
}
