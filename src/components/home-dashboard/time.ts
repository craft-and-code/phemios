import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";
/** One local clock, paused while the document is hidden; no account or network dependency. */
export function createHomeTime(
  fixed: Accessor<number | undefined>,
  enabled: Accessor<boolean> = () => true,
) {
  const [tick, setTick] = createSignal(Date.now());
  createEffect(() => {
    if (!enabled() || fixed() !== undefined) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const update = () => setTick(Date.now());
    const visibility = () => {
      stop();
      update();
      if (!document.hidden) timer = setInterval(update, 1000);
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    onCleanup(() => {
      stop();
      document.removeEventListener("visibilitychange", visibility);
    });
  });
  return () => fixed() ?? tick();
}
