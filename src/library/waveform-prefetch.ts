import { createEffect, createMemo, onCleanup } from "solid-js";
import { cdReference } from "../cd/model";
import type { PlaybackState } from "./playback-state";
/** Queue occurrences, rather than reference lookup, preserve repeats and shuffle order.
 * Polling clocks do not reset the one-second quiet period; pause/disposal do.
 */
export function createWaveformPrefetch(input: {
  state: () => PlaybackState;
  queue: () => readonly { index: number; reference: string }[];
  ready: () => boolean;
  cache: () => { prefetch: (reference: string) => void };
}) {
  const upcoming = createMemo(() => {
    const state = input.state(),
      rows = input.queue();
    const index = rows.findIndex((row) => row.index === state.index);
    const next =
      state.repeat === "one"
        ? undefined
        : (rows[index + 1] ?? (state.repeat === "all" ? rows[0] : undefined));
    return state.status === "playing" &&
      index >= 0 &&
      next &&
      next.reference.startsWith("track:") &&
      !cdReference(next.reference)
      ? next.reference
      : "";
  });
  createEffect(() => {
    const reference = upcoming(),
      held = input.cache();
    if (!reference || !input.ready()) return;
    const timer = setTimeout(() => held.prefetch(reference), 1000);
    onCleanup(() => clearTimeout(timer));
  });
}
