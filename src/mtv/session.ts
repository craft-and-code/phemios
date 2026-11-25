import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
/** Leaving the route or replacing the account retires the iframe before any late handoff completes. */
export function createMtvSession(options: {
  identity: () => unknown;
  allowed: () => boolean;
  prepare: (current: () => boolean) => Promise<void>;
  playing: () => boolean;
}) {
  const [active, setActive] = createSignal(false),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const allowed = createMemo(options.allowed);
  let generation = 0;
  const stop = () => {
    generation++;
    setActive(false);
    setBusy(false);
  };
  createEffect(() => {
    options.identity();
    allowed();
    stop();
    setError("");
  });
  createEffect(() => {
    if (active() && options.playing()) stop();
  });
  onCleanup(stop);
  async function start() {
    if (!allowed() || busy()) return;
    const identity = options.identity(),
      ticket = ++generation,
      current = () => ticket === generation && identity === options.identity() && allowed();
    setBusy(true);
    setError("");
    try {
      await options.prepare(current);
      if (current()) setActive(true);
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return { active, busy, error, start, stop };
}
