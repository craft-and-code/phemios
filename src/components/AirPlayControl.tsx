import { PresentationControl } from "./PresentationControl";
import type { AirPlayRoute } from "../platform/airplay";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { openAirPlaySettings } from "../platform/desktop";
import { AirPlayDialog } from "./AirPlayDialog";
import { ReceiverButton } from "./ReceiverDialog";

/** The native output picker and the Playback stage use the same current playback owner. */
export function AirPlayControl(props: {
  route: AirPlayRoute;
  presentationOnly?: boolean;
  onPresent?: () => void;
}) {
  const library = useLibrary(),
    player = library.player;
  const [opened, setOpened] = createSignal(false);
  const refresh = () => {
    if (opened() && !props.presentationOnly && props.route === "coreaudio") void player.discover();
  };
  onMount(() => window.addEventListener("focus", refresh));
  onCleanup(() => window.removeEventListener("focus", refresh));
  return (
    <Show
      when={props.route !== "presentation"}
      fallback={
        <PresentationControl
          mode="airplay"
          onPresent={props.onPresent}
          withLabel={!props.onPresent}
        />
      }
    >
      <ReceiverButton
        receiver="AirPlay"
        withLabel={!props.onPresent}
        onOpen={() => {
          setOpened(true);
          refresh();
        }}
      />
      <Show when={opened()}>
        <AirPlayDialog
          presentationOnly={props.presentationOnly ?? false}
          systemPicker={props.route === "control-center"}
          outputs={player.outputs()}
          device={player.device()}
          pcm={
            ["dsp", "without-effects"].includes(player.policy()) &&
            player.device() !== "@hqplayer" &&
            !library.networkAudio.active()
          }
          busy={player.busy() || player.discovering()}
          error={!props.presentationOnly && props.route === "coreaudio" ? player.error() : ""}
          onChoose={(id) => void player.chooseOutput(id)}
          onRefresh={refresh}
          onSettings={openAirPlaySettings}
          onPresent={props.onPresent}
          onClose={() => setOpened(false)}
        />
      </Show>
    </Show>
  );
}
