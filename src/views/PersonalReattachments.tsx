import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { requestAede } from "../platform/desktop";
import {
  reattachmentPath,
  recoveryPage,
  recoveryPreview,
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
    [intent, setIntent] = createSignal<RecoveryIntent>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [historyOpen, setHistoryOpen] = createSignal(false),
    [offsets, setOffsets] = createSignal({ waiting: 0, history: 0, candidates: 0 });
  let alive = true,
    ticket = 0;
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
      return true;
    },
  );
  function reader<T>(view: "waiting" | "history" | "candidates") {
    return createDiagnosticRead(
      () => {
        const held = scope();
        return held &&
          capability.current() &&
          (view !== "history" || historyOpen()) &&
          (view !== "candidates" || (selected() && submitted()))
          ? {
              held,
              offset: offsets()[view],
              from: view === "candidates" ? selected()?.reference : undefined,
              q: view === "candidates" ? submitted() : "",
            }
          : false;
      },
      async ({ held, offset, from, q }) =>
        recoveryPage<T>(
          await requestAede(
            reattachmentPath,
            { view, offset: String(offset), ...(view === "candidates" ? { from: from!, q } : {}) },
            "GET",
            null,
            held.source,
            held.owner,
          ),
          view,
          offset,
          held.source,
          view === "candidates" ? from : undefined,
        ),
    );
  }
  const waiting = reader<RecoveryRow>("waiting"),
    history = reader<RecoveryEvent>("history"),
    candidates = reader<RecoveryCandidate>("candidates");
  function clear() {
    ticket++;
    setSelected(undefined);
    setTarget(undefined);
    setPreview(undefined);
    setIntent(undefined);
    setSubmitted("");
    setQuery("");
    setError("");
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
      const reply = recoveryPreview(
        await requestAede(
          reattachmentPath,
          {},
          "POST",
          { action, ...value, ...(apply ? { revision: shown!.revision } : {}) },
          held.source,
          held.owner,
        ),
        value,
        apply,
      );
      if (!valid()) return;
      if (apply) {
        setPreview(undefined);
        setIntent(undefined);
        setSelected(undefined);
        setTarget(undefined);
        setSubmitted("");
        setMessage(t("Modification enregistrée dans Aède."));
        await Promise.all([
          waiting.refetchAfterWrite(),
          history.refetchAfterWrite(),
          library.sync(held.source),
        ]);
      } else {
        setIntent(value);
        setPreview(reply);
      }
    } catch (failure) {
      if (valid()) setError(String(failure));
    } finally {
      if (valid()) setBusy(false);
    }
  }
  return (
    <>
      <RefreshButton
        identity={scope()}
        busy={busy() || waiting.pending()}
        onRefresh={() => waiting.refetch()}
      />
      <Show when={waiting.loading() && !waiting.current()}>
        <PageLoader result />
      </Show>
      <ReattachmentView
        waiting={waiting.current()}
        history={history.current()}
        candidates={candidates.current()}
        selected={selected()}
        target={target()}
        preview={preview()}
        query={query()}
        busy={busy()}
        loading={waiting.loading() || candidates.loading()}
        writable={scope()?.owner.account.role !== "auditor"}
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
        onHistory={setHistoryOpen}
      />
    </>
  );
}
