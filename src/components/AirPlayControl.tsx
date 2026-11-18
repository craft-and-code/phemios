import type { AirPlayRoute } from "../platform/airplay";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { openAirPlaySettings } from "../platform/desktop";
import { AirPlayDialog } from "./AirPlayDialog";
import { Icon } from "./Icon";

/** The native output picker and the Playback stage use the same current playback owner. */
export function AirPlayControl(props: { route: AirPlayRoute; onPresent?: () => void }) {
  const library = useLibrary(),
    player = library.player;
  const [opened, setOpened] = createSignal(false);
  const refresh = () => {
    if (opened() && props.route === "coreaudio") void player.discover();
  };
  onMount(() => window.addEventListener("focus", refresh));
  onCleanup(() => window.removeEventListener("focus", refresh));
  return (
    <>
      <button
        type="button"
        class={props.onPresent ? "icon-button quiet" : "action-button action-button-with-icon"}
        aria-label="AirPlay"
        title="AirPlay"
        aria-haspopup="dialog"
        onClick={() => {
          setOpened(true);
          refresh();
        }}
      >
        <Icon name="airplay" />
        <Show when={!props.onPresent}>AirPlay</Show>
      </button>
      <Show when={opened()}>
        <AirPlayDialog
          systemPicker={props.route === "control-center"}
          outputs={player.outputs()}
          device={player.device()}
          pcm={
            ["dsp", "without-effects"].includes(player.policy()) &&
            player.device() !== "@hqplayer" &&
            !library.networkAudio.active()
          }
          busy={player.busy() || player.discovering()}
          error={props.route === "coreaudio" ? player.error() : ""}
          onChoose={(id) => void player.chooseOutput(id)}
          onRefresh={refresh}
          onSettings={openAirPlaySettings}
          onPresent={props.onPresent}
          onClose={() => setOpened(false)}
        />
      </Show>
    </>
  );
}
