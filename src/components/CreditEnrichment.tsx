import { createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { hasActiveEnrichment } from "../library/enrichment";
import { referenceSource } from "../library/sources";
import { CreditJobProgress } from "./CreditJobProgress";

/** Retain exact source/task ownership across navigation and refresh only the matching detail. */
export function CreditEnrichment(props: {
  reference: string;
  onSettled: () => void;
  disabled?: boolean;
}) {
  const library = useLibrary();
  const owner = () => library.sessionFor(props.reference);
  const source = () => referenceSource(props.reference);
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const ownJobs = createMemo(() =>
    library.tasks.jobs().filter((row) => (row.source ?? "server") === source()),
  );
  const job = createMemo(() =>
    ownJobs()
      .filter((row) => row.reference === props.reference && row.kind === "fetch")
      .at(-1),
  );
  createEffect(
    on(job, (next, previous) => {
      if (
        next &&
        previous &&
        next.task_id === previous.task_id &&
        next.source === previous.source &&
        next.reference === previous.reference &&
        ["running", "queued"].includes(previous.status) &&
        ["completed", "cancelled", "failed"].includes(next.status)
      )
        props.onSettled();
    }),
  );
  createEffect(
    on([() => props.reference, owner], () => {
      setError("");
      setBusy(false);
    }),
  );
  async function run(action: () => Promise<unknown>) {
    if (busy()) return;
    const reference = props.reference,
      session = owner();
    const current = () => alive && reference === props.reference && session === owner();
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <Show when={owner()?.account.role === "admin" && !library.demo}>
      <CreditJobProgress
        job={job()}
        starting={busy()}
        error={error()}
        blocked={
          props.disabled || library.tasks.enrichmentPending() || hasActiveEnrichment(ownJobs())
        }
        onStart={() => void run(() => library.tasks.enrichCredits(props.reference))}
        onCancel={() => {
          const active = job();
          if (active) void run(() => library.tasks.cancel(active.task_id, source()));
        }}
        onRetry={() => void run(() => library.tasks.restore(source()))}
      />
    </Show>
  );
}
