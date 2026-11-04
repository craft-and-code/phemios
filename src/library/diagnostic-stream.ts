import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
export interface DiagnosticTail {
  revision: number;
  entries: readonly { at: number; event: Record<string, unknown> }[];
  incomplete: boolean;
  dropped_events: number;
  skipped_records: number;
}
/** Validate the bounded native view without interpreting log text as markup or links. */
export function parseDiagnosticTail(value: unknown): DiagnosticTail {
  if (!value || typeof value !== "object") throw Error("Journal de diagnostic invalide.");
  const row = value as Record<string, unknown>;
  if (
    !Number.isSafeInteger(row.revision) ||
    Number(row.revision) < 0 ||
    !Array.isArray(row.entries) ||
    row.entries.length > 200 ||
    typeof row.incomplete !== "boolean" ||
    !Number.isSafeInteger(row.dropped_events) ||
    Number(row.dropped_events) < 0 ||
    !Number.isSafeInteger(row.skipped_records) ||
    Number(row.skipped_records) < 0
  )
    throw Error("Journal de diagnostic invalide.");
  for (const entry of row.entries) {
    if (
      !entry ||
      typeof entry !== "object" ||
      !Number.isSafeInteger(entry.at) ||
      entry.at < 0 ||
      entry.at > 8_640_000_000_000_000 ||
      !entry.event ||
      typeof entry.event !== "object" ||
      Array.isArray(entry.event) ||
      JSON.stringify(entry).length > 8192
    )
      throw Error("Journal de diagnostic invalide.");
  }
  return value as DiagnosticTail;
}
/** Poll only the mounted, enabled console; unchanged revisions retain text and selection. */
export function createDiagnosticStream(
  enabled: () => boolean,
  read: () => Promise<unknown>,
  paused: () => boolean = () => false,
) {
  const [live, setLive] = createSignal(true),
    [data, setData] = createSignal<DiagnosticTail>(),
    [error, setError] = createSignal("");
  let active = true,
    generation = 0,
    pending: Promise<void> | undefined;
  function refresh(force = false): Promise<void> {
    if (!active || !enabled() || (!force && (!live() || paused()))) return Promise.resolve();
    if (pending) return pending;
    const ticket = generation;
    pending = (async () => {
      try {
        const value = parseDiagnosticTail(
          await Promise.resolve().then(() => {
            if (!active || ticket !== generation) throw Error("Diagnostic read cancelled.");
            return read();
          }),
        );
        if (active && ticket === generation) {
          setData((previous) =>
            previous?.revision === value.revision ? { ...value, entries: previous.entries } : value,
          );
          setError("");
        }
      } catch (failure) {
        if (active && ticket === generation)
          setError(failure instanceof Error ? failure.message : String(failure));
      } finally {
        pending = undefined;
      }
    })();
    return pending;
  }
  createEffect(
    on(
      () => enabled() && live(),
      (ready) => {
        if (ready) void refresh();
        else generation++;
      },
    ),
  );
  const timer = setInterval(() => void refresh(), 1000);
  onCleanup(() => {
    active = false;
    generation++;
    clearInterval(timer);
  });
  const text = createMemo(
    () =>
      data()
        ?.entries.map(
          (entry) => `${new Date(entry.at).toISOString()} ${JSON.stringify(entry.event)}`,
        )
        .join("\n") ?? "",
  );
  return {
    data,
    error,
    live,
    setLive,
    text,
    refresh,
    async retirePending() {
      generation++;
      await pending;
    },
    reset() {
      generation++;
      setData(undefined);
      setError("");
    },
  };
}
