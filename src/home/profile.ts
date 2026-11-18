import { createEffect, createSignal, onCleanup } from "solid-js";
import { defaultHomeSettings, parseHomeSettings, type HomeSettings } from "./settings";

type HomeAvatar = Pick<HomeSettings, "avatarUrl" | "avatarInstrument">;

function withAvatar(settings: HomeSettings, avatar: HomeAvatar): HomeSettings {
  const next = { ...settings };
  delete next.avatarUrl;
  delete next.avatarInstrument;
  return { ...next, ...avatar };
}
/** Reuse the shared account-profile store; this controller owns only Home's validated projection and explicit intents. */
export function createHomeProfile(options: {
  identity: () => unknown;
  read: () => string | null;
  write: (value: HomeSettings) => void;
  encode: (file: File) => Promise<string>;
}) {
  const [value, setValue] = createSignal(defaultHomeSettings()),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [ready, setReady] = createSignal(false);
  let owner: unknown = Symbol(),
    generation = 0,
    disposed = false,
    blocked = false,
    operation: AbortController | undefined;
  const current = (held: unknown, ticket: number) =>
    !disposed && held === options.identity() && ticket === generation;
  function reload() {
    if (disposed) return;
    const next = options.identity();
    if (next !== owner) {
      owner = next;
      generation++;
      operation?.abort();
      operation = undefined;
      blocked = false;
      setReady(false);
      setBusy(false);
      setError("");
      setValue(defaultHomeSettings());
    }
    try {
      const raw = options.read();
      setValue(raw === null ? defaultHomeSettings() : parseHomeSettings(JSON.parse(raw)));
      blocked = false;
      setReady(true);
      setError("");
    } catch (failure) {
      blocked = true;
      setReady(false);
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  }
  createEffect(() => {
    options.identity();
    reload();
  });
  onCleanup(() => {
    disposed = true;
    generation++;
    operation?.abort();
  });
  function commit(update: (held: HomeSettings) => HomeSettings) {
    if (disposed || blocked || options.identity() !== owner) return false;
    try {
      const next = parseHomeSettings(update(value()));
      options.write(next);
      setValue(next);
      setError("");
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  }
  async function prepare<T>(
    read: (signal: AbortSignal) => Promise<T>,
    apply: (value: HomeSettings, result: T) => HomeSettings,
  ) {
    if (disposed || blocked || busy() || options.identity() !== owner) return;
    const held = options.identity(),
      ticket = generation,
      control = new AbortController();
    operation = control;
    setBusy(true);
    setError("");
    try {
      const result = await read(control.signal);
      if (current(held, ticket) && !control.signal.aborted)
        commit((latest) => apply(latest, result));
    } catch (failure) {
      if (current(held, ticket) && !control.signal.aborted)
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (operation === control) operation = undefined;
      if (current(held, ticket)) setBusy(false);
    }
  }
  return {
    value,
    ready,
    error,
    busy,
    reload,
    avatar: (file: File) =>
      prepare(
        () => options.encode(file),
        (latest, avatarUrl) => withAvatar(latest, { avatarUrl }),
      ),
    setAvatar: (avatar: HomeAvatar) => !busy() && commit((latest) => withAvatar(latest, avatar)),
    update: (change: (held: HomeSettings) => HomeSettings) => !busy() && commit(change),
  };
}
