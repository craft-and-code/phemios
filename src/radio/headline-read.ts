import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";

const idleRefresh = 15 * 60 * 1000;
const playbackRefresh = 30 * 60 * 1000;
const retry = 60 * 1000;

/** Refresh headlines for the visible edition, retiring pending results on disable or a change of scope. */
export function createHeadlineRead<K>(
  key: Accessor<K | false>,
  read: (key: K, signal: AbortSignal) => Promise<readonly string[]>,
  playing: Accessor<boolean> = () => false,
) {
  const [value, setValue] = createSignal<{ key: K; value: readonly string[] }>();
  const [failed, setFailed] = createSignal(false);
  createEffect(() => {
    const held = key();
    setValue(undefined);
    setFailed(false);
    if (held === false) return;
    const control = new AbortController();
    const [completed, setCompleted] = createSignal<{ at: number; retry: boolean }>();
    async function load(scope: K) {
      let retrySoon = true;
      try {
        const result = await read(scope, control.signal);
        retrySoon = !result.length;
        if (!control.signal.aborted) {
          setValue({ key: scope, value: result });
          setFailed(false);
        }
      } catch {
        if (!control.signal.aborted) setFailed(true);
      }
      if (!control.signal.aborted) setCompleted({ at: Date.now(), retry: retrySoon });
    }
    onCleanup(() => control.abort());
    createEffect(() => {
      const last = completed();
      if (!last) return;
      const interval = last.retry ? retry : playing() ? playbackRefresh : idleRefresh;
      const timer = setTimeout(
        () => {
          setCompleted(undefined);
          void load(held);
        },
        Math.max(0, last.at + interval - Date.now()),
      );
      onCleanup(() => clearTimeout(timer));
    });
    void load(held);
  });
  return {
    failed,
    value: () => {
      const held = value();
      return held && key() === held.key ? held.value : undefined;
    },
  };
}
