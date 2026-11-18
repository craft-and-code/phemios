import { createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { isNative } from "../platform/desktop";
import { castPresentation } from "../platform/cast";
import { webEnabled, webMode } from "../web/runtime";
import { Icon } from "./Icon";
import { NetworkAudio } from "./NetworkAudio";
import { ChromecastDialog } from "./ChromecastDialog";

export function ChromecastControl(props: { onPresent: () => void }) {
  const audio = useLibrary().networkAudio;
  const [opened, setOpened] = createSignal(false);
  const present = castPresentation(isNative(), navigator);
  const canSend = () => audio.enabled() && (!webEnabled() || webMode() === "personal");
  return (
    <Show when={canSend() || present}>
      <button
        type="button"
        class="icon-button quiet cast-control"
        aria-label="Chromecast"
        title="Chromecast"
        aria-haspopup="dialog"
        onClick={() => setOpened(true)}
      >
        <Icon name="cast" />
      </button>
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
