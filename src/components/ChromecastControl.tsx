import { createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { isNative } from "../platform/desktop";
import { castPresentation } from "../platform/cast";
import { webEnabled, webMode } from "../web/runtime";
import { ReceiverButton } from "./ReceiverDialog";
import { NetworkAudio } from "./NetworkAudio";
import { ChromecastDialog } from "./ChromecastDialog";

export function ChromecastControl(props: { onPresent: () => void; video?: boolean }) {
  const audio = useLibrary().networkAudio;
  const [opened, setOpened] = createSignal(false);
  const present = castPresentation(isNative(), navigator);
  const canSend = () =>
    !props.video && audio.enabled() && (!webEnabled() || webMode() === "personal");
  return (
    <Show when={canSend() || present}>
      <ReceiverButton receiver="Chromecast" onOpen={() => setOpened(true)} />
      <Show when={opened()}>
        <ChromecastDialog
          presentation={present}
          onClose={() => setOpened(false)}
          onPresent={props.onPresent}
        >
          <Show when={canSend()}>
            <NetworkAudio castOnly />
          </Show>
        </ChromecastDialog>
      </Show>
    </Show>
  );
}
