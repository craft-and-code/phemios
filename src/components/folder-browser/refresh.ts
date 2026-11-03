import { createEffect, createSignal, onCleanup, type Accessor } from "solid-js";

/** Show explicit refresh activity for a full second and until the read settles. */
export function createRefreshIndicator(reading: Accessor<boolean>, request: () => void) {
  const [active, setActive] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => {
    if (!reading() && timer === undefined) setActive(false);
  });
  onCleanup(() => clearTimeout(timer));
  return {
    active,
    run: () => {
      if (active() || reading()) return;
      setActive(true);
      timer = setTimeout(() => {
        timer = undefined;
        if (!reading()) setActive(false);
      }, 1000);
      request();
    },
  };
}
