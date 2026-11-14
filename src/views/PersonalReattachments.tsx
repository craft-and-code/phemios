import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { requestAede } from "../platform/desktop";
import {
  reattachmentPath,
  recoveryPage,
  recoveryPreview,
  recoveryForget,
  recoveryForgetAll,
  type RecoveryForgetAll,
  type RecoveryForget,
  type RecoveryRow,
  type RecoveryCandidate,
  type RecoveryEvent,
  type RecoveryIntent,
  type RecoveryPreview,
} from "../library/reattachments";
import { ReattachmentView } from "../components/ReattachmentView";
import { PageLoader } from "../components/PageLoader";
import { RefreshButton } from "../components/RefreshButton";
import { t } from "../i18n";
/** Reads and one-shot previewed mutations stay on the captured engine/login/policy. */
export function PersonalReattachments() {
  const library = useLibrary();
  const scope = createMemo(() => {
    const owner = library.session(),
      source = library.source();
    return owner && library.parental.available(source)
      ? { owner, source, policy: library.parental.viewScope() }
      : undefined;
  });
  const [selected, setSelected] = createSignal<RecoveryRow>(),
    [target, setTarget] = createSignal<RecoveryCandidate>(),
    [query, setQuery] = createSignal(""),
    [submitted, setSubmitted] = createSignal(""),
    [preview, setPreview] = createSignal<RecoveryPreview>(),
    [forgetting, setForgetting] = createSignal<string>(),
    [forgetPreview, setForgetPreview] = createSignal<RecoveryForget>(),
    [forgetAllPreview, setForgetAllPreview] = createSignal<RecoveryForgetAll>(),
    [intent, setIntent] = createSignal<RecoveryIntent>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [offsets, setOffsets] = createSignal({ waiting: 0, history: 0, candidates: 0 });
  let alive = true,
    ticket = 0;
  let reads: Promise<unknown> = Promise.resolve();
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    // Recovery requests share Aède's non-waiting personal-store lock.
    const next = reads.then(operation);
    reads = next.catch(() => undefined);
    return next;
  }
  onCleanup(() => {
    alive = false;
    ticket++;
  });
  createEffect(() => {
    scope();
    ticket++;
    setSelected(undefined);
    setTarget(undefined);
    setPreview(undefined);
    setForgetting(undefined);
    setForgetPreview(undefined);
    setForgetAllPreview(undefined);
    setIntent(undefined);
    setQuery("");
    setSubmitted("");
    setBusy(false);
    setError("");
    setMessage("");
    setOffsets({ waiting: 0, history: 0, candidates: 0 });
  });
  const capability = createDiagnosticRead(
    () => scope() || false,
    async (held) => {
      const info = await requestAede<{ capabilities?: string[] }>(
        "/api/v1/status",
        {},
        "GET",
        null,
        held.source,
        held.owner,
      );
      if (!info.capabilities?.includes("personal_reattachments_v1"))
        throw Error(t("Mettez à jour Aède et Phémios pour réassocier vos données."));
      return info.capabilities;
    },
  );
  function reader<T>(view: "waiting" | "history" | "candidates") {
    const offset = createMemo(() => offsets()[view]);
    return createDiagnosticRead(
      () => {
        const held = scope();
        return held &&
          capability.current() &&
          (view !== "candidates" || (selected() && submitted()))
          ? {
              held,
              offset: offset(),
              from: view === "candidates" ? selected()?.reference : undefined,
              q: view === "candidates" ? submitted() : "",
            }
          : false;
      },
      ({ held, offset, from, q }, admission) =>
        serialize(async () => {
          if (!admission.current()) throw new Error("Retired recovery read");
          return recoveryPage<T>(
            await requestAede(
              reattachmentPath,
              {
                view,
                offset: String(offset),
                ...(view === "candidates" ? { from: from!, q } : {}),
              },
              "GET",
              null,
              held.source,
              held.owner,
            ),
            view,
            offset,
            held.source,
            view === "candidates" ? from : undefined,
          );
        }),
      { retainOnError: true },
    );
  }
  const waiting = reader<RecoveryRow>("waiting"),
    history = reader<RecoveryEvent>("history"),
    candidates = reader<RecoveryCandidate>("candidates");
  const canForget = () =>
    capability.current()?.includes("personal_reattachment_forget_v1") === true;
  const canForgetAll = () =>
    capability.current()?.includes("personal_reattachment_forget_all_v1") === true;
  function clear() {
    ticket++;
    setSelected(undefined);
    setTarget(undefined);
    setPreview(undefined);
    setForgetting(undefined);
    setForgetPreview(undefined);
    setForgetAllPreview(undefined);
    setIntent(undefined);
    setSubmitted("");
    setQuery("");
    setError("");
  }
  function post(held: NonNullable<ReturnType<typeof scope>>, body: object, valid: () => boolean) {
    return serialize(() =>
      valid()
        ? requestAede<unknown>(reattachmentPath, {}, "POST", body, held.source, held.owner)
        : Promise.resolve(undefined),
    );
  }
  async function run(value: RecoveryIntent, apply = false) {
    const held = scope(),
      shown = preview();
    if (
      !held ||
      busy() ||
      held.owner.account.role === "auditor" ||
      (apply && (!shown || intent() !== value))
    )
      return;
    const current = ++ticket,
      valid = () => alive && scope() === held && ticket === current;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const action =
        "id" in value ? (apply ? "undo" : "preview_undo") : apply ? "apply" : "preview";
      const raw = await post(
        held,
        { action, ...value, ...(apply ? { revision: shown!.revision } : {}) },
        valid,
      );
      if (!valid()) return;
      const reply = recoveryPreview(raw, value, apply);
      if (apply) {
        setPreview(undefined);
        setIntent(undefined);
        setSelected(undefined);
        setTarget(undefined);
        setSubmitted("");
        setMessage(t("Modification enregistrée dans Aède."));
        await Promise.all([waiting.refetchAfterWrite(), history.refetchAfterWrite()]);
        if (valid()) void library.sync(held.source);
      } else {
        setIntent(value);
        setPreview(reply);
      }
    } catch (failure) {
      if (valid()) setError(t(failure instanceof Error ? failure.message : String(failure)));
    } finally {
      if (valid()) setBusy(false);
    }
  }
  async function forget(row: RecoveryRow, apply = false) {
    const held = scope();
    const confirmed = forgetPreview();
    if (
      !held ||
      !canForget() ||
      held.owner.account.role === "auditor" ||
      busy() ||
      (apply && confirmed?.reference !== row.reference)
    )
      return;
    if (!apply) clear();
    const current = ++ticket;
    const valid = () => alive && scope() === held && ticket === current;
    setForgetting(row.reference);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const raw = await post(
        held,
        {
          action: apply ? "forget" : "preview_forget",
          from: row.reference,
          ...(apply ? { revision: confirmed!.revision } : {}),
        },
        valid,
      );
      if (!valid()) return;
      const result = recoveryForget(raw, row.reference, apply);
      if (!apply) {
        setForgetPreview(result);
        return;
      }
      setForgetPreview(undefined);
      setForgetting(undefined);
      setMessage(t("Données personnelles supprimées."));
      const currentPage = waiting.current();
      if (currentPage?.items.length === 1 && currentPage.offset > 0)
        setOffsets((value) => ({
          ...value,
          waiting: Math.max(0, value.waiting - currentPage.limit),
        }));
      await Promise.all([waiting.refetchAfterWrite(), history.refetchAfterWrite()]);
      if (valid()) void library.sync(held.source);
    } catch (failure) {
      if (valid()) {
        setError(t(failure instanceof Error ? failure.message : String(failure)));
        setForgetPreview(undefined);
        setForgetting(undefined);
      }
    } finally {
      if (valid()) setBusy(false);
    }
  }
  async function forgetAll(apply = false) {
    const held = scope();
    const confirmed = forgetAllPreview();
    if (
      !held ||
      !canForgetAll() ||
      held.owner.account.role === "auditor" ||
      busy() ||
      (apply && !confirmed)
    )
      return;
    clear();
    const current = ticket;
    const valid = () => alive && scope() === held && ticket === current;
    setBusy(true);
    setMessage("");
    try {
      const raw = await post(
        held,
        confirmed && apply
          ? { action: "forget_all", revision: confirmed.revision }
          : { action: "preview_forget_all" },
        valid,
      );
      if (!valid()) return;
      const result = recoveryForgetAll(raw, apply ? confirmed : undefined);
      if (!apply && result.total) {
        setForgetAllPreview(result);
        return;
      }
      if (offsets().waiting) setOffsets((value) => ({ ...value, waiting: 0 }));
      if (apply) {
        setMessage(t("Données personnelles supprimées."));
        await Promise.all([waiting.refetchAfterWrite(), history.refetchAfterWrite()]);
        if (valid()) void library.sync(held.source);
      } else await waiting.refetchAfterWrite();
    } catch (failure) {
      if (valid()) setError(t(failure instanceof Error ? failure.message : String(failure)));
    } finally {
      if (valid()) setBusy(false);
    }
  }
  return (
    <>
      <Show when={waiting.loading() && !waiting.current()}>
        <PageLoader result />
      </Show>
      <ReattachmentView
        refresh={
          <RefreshButton
            identity={scope()}
            busy={busy() || waiting.pending()}
            disabled={busy()}
            onRefresh={() => Promise.allSettled([waiting.refetch(), history.refetch()])}
          />
        }
        waiting={waiting.current()}
        canForget={canForget()}
        canForgetAll={canForgetAll()}
        forgetAllPreview={forgetAllPreview()}
        onForgetAll={() => void forgetAll()}
        onConfirmForgetAll={() => void forgetAll(true)}
        forgetting={forgetting()}
        forgetPreview={forgetPreview()}
        onForget={(row) => void forget(row)}
        onConfirmForget={(row) => void forget(row, true)}
        onCancelForget={clear}
        history={history.current()}
        candidates={candidates.current()}
        selected={selected()}
        target={target()}
        preview={preview()}
        query={query()}
        busy={busy()}
        loading={waiting.loading() || candidates.loading()}
        writable={!!scope() && scope()?.owner.account.role !== "auditor"}
        error={
          error() || capability.error() || waiting.error() || history.error() || candidates.error()
        }
        message={message()}
        onSelect={(row) => {
          clear();
          setSelected(row);
        }}
        onTarget={(row) => {
          setTarget(row);
          setPreview(undefined);
          setIntent(undefined);
        }}
        onQuery={(value) => {
          setQuery(value);
          setSubmitted("");
          setTarget(undefined);
          setPreview(undefined);
          setIntent(undefined);
        }}
        onSearch={() => {
          setOffsets({ ...offsets(), candidates: 0 });
          setSubmitted(query().trim());
        }}
        onPage={(view, offset) => {
          setOffsets({ ...offsets(), [view]: offset });
          if (view === "candidates") {
            setTarget(undefined);
            setPreview(undefined);
            setIntent(undefined);
          }
        }}
        onPreview={() => {
          if (selected() && target())
            void run({ from: selected()!.reference, to: target()!.reference });
        }}
        onUndo={(id) => {
          clear();
          void run({ id });
        }}
        onApply={() => {
          const value = intent();
          if (value) void run(value, true);
        }}
        onCancel={clear}
      />
    </>
  );
}
