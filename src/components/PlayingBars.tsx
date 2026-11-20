import { Show } from "solid-js";
import { useLibrary } from "../library/context";
import { PlayingBarsView } from "./PlayingBarsView";
/** Measured levels with distinct response envelopes and FlacCompagnon's centred dimensions. */
export function PlayingBars(props: { reference: string }) {
  const player = useLibrary().player;
  const selected = () =>
    !!props.reference &&
    player.state().reference === props.reference &&
    ["playing", "paused", "connecting"].includes(player.visualState().status);
  return (
    <Show when={selected()}>
      <PlayingBarsView
        reference={player.state().reference}
        playing={player.visualState().status === "playing"}
        level={player.visualState().level}
      />
    </Show>
  );
}
