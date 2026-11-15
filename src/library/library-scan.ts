import { createMemo, createSignal, onCleanup } from "solid-js";
import type { createJobs } from "./jobs";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { t } from "../i18n";
/** Application-owned admission keeps root edits and their one follow-up scan alive across navigation. */
export function createLibraryScan(options: {
  session: (source: SourceId) => AccountSession | undefined;
  tasks: Pick<ReturnType<typeof createJobs>, "jobs" | "track" | "restore" | "cancel">;
}) {
  const scopes = {
    local: createMemo(() => ({ owner: options.session("local") })),
    server: createMemo(() => ({ owner: options.session("server") })),
  };
  const [selected, setSelected] = createSignal<{
    id: number;
    source: SourceId;
    scope: ReturnType<typeof scopes.local>;
  }>();
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const task = () => {
    const held = selected();
    return !disposed && held && held.scope === scopes[held.source]()
      ? options.tasks.jobs().find((row) => row.task_id === held.id && row.source === held.source)
      : undefined;
  };
  const changes = new Set<SourceId>();
  const controller = {
    task,
    source: () => selected()?.source ?? "local",
    async start(
      source: SourceId,
      submit: (owner: AccountSession) => Promise<{ task_id: number; status: "queued" }>,
    ) {
      const scope = scopes[source]();
      if (disposed || scope.owner?.account.role !== "admin")
        throw new Error(t("Droits administrateur nécessaires."));
      const result = await submit(scope.owner);
      if (disposed || scope !== scopes[source]()) return false;
      options.tasks.track(result, "scan", source);
      setSelected({ id: result.task_id, source, scope });
      return true;
    },
    async change(
      source: SourceId,
      mutate: (changed: () => void, current: () => boolean, owner: AccountSession) => Promise<void>,
      submit: (owner: AccountSession) => Promise<{ task_id: number; status: "queued" }>,
    ): Promise<boolean> {
      const scope = scopes[source]();
      const current = () => !disposed && scopes[source]() === scope;
      if (!current() || scope.owner?.account.role !== "admin")
        throw new Error(t("Droits administrateur nécessaires."));
      if (
        changes.has(source) ||
        options.tasks
          .jobs()
          .some(
            (job) =>
              job.source === source &&
              job.kind === "scan" &&
              ["queued", "running"].includes(job.status),
          )
      )
        throw new Error(t("Un scan ou une modification de dossiers est déjà en cours."));
      changes.add(source);
      let changed = false,
        started = false;
      const failures: unknown[] = [];
      try {
        try {
          await mutate(
            () => {
              changed = true;
            },
            current,
            scope.owner,
          );
        } catch (failure) {
          failures.push(failure);
        }
        if (changed && current()) {
          try {
            started = await controller.start(source, submit);
          } catch (failure) {
            failures.push(failure);
          }
        }
        if (failures.length === 1) throw failures[0];
        if (failures.length)
          throw new Error(
            failures
              .map((failure) => (failure instanceof Error ? failure.message : String(failure)))
              .join("\n"),
          );
        return started;
      } finally {
        changes.delete(source);
      }
    },
    async refresh() {
      if (task()) await options.tasks.restore(selected()!.source);
    },
    async cancel() {
      const current = task();
      if (current) await options.tasks.cancel(current.task_id, selected()!.source);
    },
  };
  return controller;
}
