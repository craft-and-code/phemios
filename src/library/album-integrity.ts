import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { referenceSource, type SourceId } from "./sources";
import type { AccountSession } from "./server";
import type { Job } from "./jobs";
import { parseIntegrityResults, type IntegrityResult } from "./integrity-results";
export { integrityPath, parseIntegrityResults, type IntegrityResult } from "./integrity-results";
/** One mounted album owns only the check it explicitly starts; historical task results stay invisible. */
export function createAlbumIntegrity(options: {
  release: () => string;
  session: () => AccountSession | undefined;
  paths: () => readonly string[];
  /** A replaced catalogue snapshot retires transient verdicts, including a same-second refresh. */
  revision?: () => unknown;
  jobs: () => readonly Job[];
  start: (release: string, skipFiles: readonly string[]) => Promise<number>;
  cancel: (id: number, source: SourceId) => Promise<unknown>;
}) {
  const pathKey = createMemo(() => JSON.stringify(options.paths()));
  const scope = createMemo(() => ({
    release: options.release(),
    owner: options.session(),
    paths: pathKey(),
    revision: options.revision?.(),
  }));
  type Run = {
    id?: number;
    scope: ReturnType<typeof scope>;
    paths: readonly string[];
    retained: Map<string, IntegrityResult>;
  };
  const [task, setTask] = createSignal<Run>(),
    [pending, setPending] = createSignal(false),
    [error, setError] = createSignal(""),
    [cancelError, setCancelError] = createSignal<{
      id: number;
      scope: ReturnType<typeof scope>;
      message: string;
    }>();
  let cancellation = 0,
    generation = 0,
    disposed = false;
  createEffect(
    on(
      scope,
      () => {
        generation++;
        setTask(undefined);
        setPending(false);
        setError("");
        setCancelError(undefined);
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    disposed = true;
    generation++;
  });
  const current = createMemo(() =>
    options
      .jobs()
      .find(
        (job) =>
          task()?.scope === scope() &&
          job.task_id === task()?.id &&
          job.source === referenceSource(scope().release) &&
          job.release === scope().release &&
          job.kind === "check",
      ),
  );
  const active = createMemo(() =>
    options
      .jobs()
      .find(
        (job) =>
          job.release === scope().release &&
          job.source === referenceSource(scope().release) &&
          job.kind === "check" &&
          ["queued", "running"].includes(job.status),
      ),
  );
  // A cancellation refusal belongs only to its still-active check, never its final verdict.
  const cancellationFailure = () => {
    const held = cancelError();
    return held?.scope === scope() && held.id === active()?.task_id ? held.message : "";
  };
  const result = createMemo(
    (
      previous:
        | { values: Map<string, IntegrityResult>; error: string; task: ReturnType<typeof task> }
        | undefined,
    ) => {
      const job = current();
      const run = task();
      const empty = () => ({
        values: new Map<string, IntegrityResult>(run?.scope === scope() ? run.retained : []),
        error: "",
        task: run,
      });
      if (!scope().owner || !job || !run) return empty();
      const final = ["completed", "failed"].includes(job.status) ? job.result : undefined;
      const partial = ["running", "cancelled"].includes(job.status)
        ? job.partial_result
        : undefined;
      const output = final ?? partial;
      if (!output) return empty();
      try {
        const values = new Map(run.retained);
        for (const [path, verdict] of parseIntegrityResults(output, run.paths, !final))
          values.set(path, verdict);
        if (previous?.task === task())
          for (const [path, next] of values) {
            const held = previous?.values.get(path);
            if (
              held &&
              held.status === next.status &&
              held.verifier === next.verifier &&
              held.message === next.message
            )
              values.set(path, held);
          }
        return { values, error: "", task: task() };
      } catch (failure) {
        return { ...empty(), error: String(failure) };
      }
    },
  );
  return {
    busy: () => pending() || !!active(),
    canCancel: () => !disposed && scope().owner?.account.role === "admin" && !!active(),
    enabled: () =>
      scope().owner?.account.role === "admin" &&
      options.paths().length > 0 &&
      options.paths().every(Boolean),
    result: (path: string | undefined) =>
      path === undefined ? undefined : result().values.get(path),
    error: () =>
      error() ||
      cancellationFailure() ||
      current()?.tracking_error ||
      result().error ||
      (!current()?.result ? (current()?.error?.message ?? "") : ""),
    async start() {
      if (disposed || this.busy() || !this.enabled()) return;
      const captured = scope(),
        ticket = ++generation;
      // Only a cancelled, valid current run can contribute completed files.
      // A new pass after completion deliberately tests every file again.
      const resumable =
        current()?.status === "cancelled" ||
        (task()?.scope === captured && task()?.id === undefined);
      const retained =
        resumable && !result().error
          ? new Map(result().values)
          : new Map<string, IntegrityResult>();
      const paths = [...new Set(options.paths())];
      if (retained.size === paths.length) retained.clear();
      const skipFiles = paths.filter((path) => retained.has(path));
      const run: Run = {
        scope: captured,
        paths: paths.filter((path) => !retained.has(path)),
        retained,
      };
      setTask(run);
      setError("");
      setCancelError(undefined);
      setPending(true);
      try {
        const id = await options.start(captured.release, skipFiles);
        if (!disposed && ticket === generation && scope() === captured) setTask({ ...run, id });
      } catch (failure) {
        if (!disposed && ticket === generation && scope() === captured) setError(String(failure));
      } finally {
        if (!disposed && ticket === generation && scope() === captured) setPending(false);
      }
    },
    async cancel() {
      const job = active(),
        captured = scope(),
        ticket = generation;
      if (!job || disposed || captured.owner?.account.role !== "admin") return;
      const attempt = ++cancellation;
      setCancelError(undefined);
      try {
        await options.cancel(job.task_id, referenceSource(captured.release));
      } catch (failure) {
        if (
          !disposed &&
          ticket === generation &&
          scope() === captured &&
          attempt === cancellation &&
          active()?.task_id === job.task_id
        )
          setCancelError({ id: job.task_id, scope: captured, message: String(failure) });
      }
    },
  };
}

/** A disclosure belongs to one failed verdict object; a fresh result never inherits its open state. */
export function createIntegrityDisclosure(result: () => IntegrityResult | undefined) {
  const [selected, setSelected] = createSignal<IntegrityResult>();
  const open = () => result()?.status === "ko" && selected() === result();
  return {
    open,
    toggle() {
      if (result()?.status === "ko") setSelected(open() ? undefined : result());
    },
    close() {
      setSelected(undefined);
    },
  };
}
