import { createEffect, createSignal, on, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { referenceSource } from "../library/sources";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { SaveAnalysisImport } from "./SaveAnalysisImport";

export function TrackAnalysisActions(props: { reference: string; onSaved: () => void }) {
  const library = useLibrary();
  const owner = () => library.sessionFor(props.reference);
  const source = () => referenceSource(props.reference);
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  const job = () =>
    library.tasks
      .jobs()
      .filter(
        (row) =>
          (row.kind === "analyze" || row.task_kind === "analysis") &&
          row.reference === props.reference &&
          row.source === source(),
      )
      .at(-1);
  const active = () => job()?.status === "queued" || job()?.status === "running";
  createEffect(
    on(job, (current, previous) => {
      if (
        current?.status === "completed" &&
        current.task_id === previous?.task_id &&
        (previous.status === "queued" || previous.status === "running")
      )
        props.onSaved();
    }),
  );
  async function run(work: () => Promise<unknown>) {
    const held = owner(),
      reference = props.reference;
    if (pending() || held?.account.role !== "admin") return;
    setPending(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      if (owner() === held && props.reference === reference) setError(String(failure));
    } finally {
      setPending(false);
    }
  }
  return (
    <Show when={owner()?.account.role === "admin" && owner()} keyed>
      {(session) => (
        <div class="track-navigation">
          <Show
            when={active()}
            fallback={
              <ActionButton
                icon="wave"
                busy={pending()}
                onClick={() =>
                  void run(() => library.tasks.start("analyze", props.reference, false))
                }
              >
                {t("Analyser la piste")}
              </ActionButton>
            }
          >
            <ActionButton
              icon="stop"
              disabled={pending()}
              onClick={() => {
                const running = job();
                if (running) void run(() => library.tasks.cancel(running.task_id, source()));
              }}
            >
              {t("Annuler l’analyse")}
            </ActionButton>
            <small role="status">
              {job()?.status === "queued" ? t("Traitement en attente…") : t("Traitement en cours…")}
            </small>
          </Show>
          <SaveAnalysisImport
            owner={session}
            source={source()}
            current={() => owner() === session}
            onSaved={props.onSaved}
          />
          <Feedback
            error
            persistent
            message={error() || (job()?.status === "failed" ? (job()?.error?.message ?? "") : "")}
          />
        </div>
      )}
    </Show>
  );
}
