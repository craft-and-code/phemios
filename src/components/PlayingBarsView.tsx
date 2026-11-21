import { createEffect, createSignal, For } from "solid-js";
import { equalizerHeights } from "../library/equalizer";
import { t } from "../i18n";

/** Shared non-interactive output indicator; heights follow measured levels, never a timer or random data. */
export function PlayingBarsView(props: { reference: string; playing: boolean; level: number }) {
  const [heights, setHeights] = createSignal([0, 0, 0, 0]);
  let reference = "";
  createEffect(() => {
    // Observe every input even when a new reference takes the reset branch.
    const current = props.reference,
      playing = props.playing,
      level = props.level;
    if (reference !== current || !playing) {
      reference = current;
      setHeights(playing ? equalizerHeights([0, 0, 0, 0], level) : [0, 0, 0, 0]);
    } else setHeights((previous) => equalizerHeights(previous, level));
  });
  return (
    <span
      class="playing-bars"
      role="img"
      aria-label={
        props.playing ? t("Niveau audio de la piste en lecture") : t("Indicateur audio en pause")
      }
    >
      <For each={[0, 1, 2, 3]}>
        {(i) => <span style={{ height: `${props.playing ? 3 + (heights()[i] ?? 0) * 9 : 2}px` }} />}
      </For>
    </span>
  );
}
