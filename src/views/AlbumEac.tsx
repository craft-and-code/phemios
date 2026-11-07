import { createEffect, createMemo, createSignal, on, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createCatalogDetail } from "../library/catalog-detail";
import { readEac } from "../library/eac";
import { EacReport } from "../components/EacReport";
import { t } from "../i18n";
/** Checks belong to Aède's task registry and survive navigation; presentation follows the active login. */
export function AlbumEac(props: { reference: string }) {
  const library = useLibrary();
  const read = createCatalogDetail(
    () => !library.demo && props.reference,
    () => library.sessionFor(props.reference),
    (reference, owner, admission) => readEac(reference, owner, admission.current),
  );
  const task = () =>
    library.tasks
      .jobs()
      .slice()
      .reverse()
      .find(
        (j) =>
          (j.kind === "eac" || j.task_kind === "eac_verify") &&
          (j.release === props.reference || j.reference === props.reference),
      );
  const active = () =>
    task() && ["queued", "running"].includes(task()!.status) ? task() : undefined;
  const scope = createMemo(() => ({
    reference: props.reference,
    owner: library.sessionFor(props.reference),
  }));
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  createEffect(
    on(scope, () => {
      setPending(false);
      setError("");
    }),
  );
  createEffect(
    on(
      () => task()?.status,
      (status, previous) => {
        if (status !== previous && ["completed", "failed", "cancelled"].includes(status ?? ""))
          void read.refetchAfterWrite();
      },
    ),
  );
  async function start() {
    const captured = scope();
    if (pending() || active()) return;
    setPending(true);
    setError("");
    try {
      await library.tasks.start("eac", captured.reference, false);
    } catch (e) {
      if (scope() === captured)
        setError(e instanceof Error ? e.message : t("Vérification impossible."));
    } finally {
      if (scope() === captured) setPending(false);
    }
  }
  async function cancel() {
    const captured = scope(),
      job = active();
    if (!job) return;
    try {
      await library.tasks.cancel(job.task_id, job.source);
    } catch (e) {
      if (scope() === captured) setError(e instanceof Error ? e.message : t("Arrêt impossible."));
    }
  }
  return (
    <Show when={read.current()}>
      {(report) => (
        <EacReport
          report={report()}
          busy={pending() || !!active()}
          canVerify={scope().owner?.account.role === "admin" && !report().logs.some((e) => e.error)}
          error={
            error() ||
            read.error() ||
            task()?.tracking_error ||
            (task()?.status === "failed"
              ? t(
                  "Le contrôle EAC n’a pas pu se terminer. Consultez les journaux et relancez la vérification.",
                )
              : "") ||
            ""
          }
          progress={active()?.progress}
          onVerify={() => void start()}
          onCancel={() => void cancel()}
        />
      )}
    </Show>
  );
}
