import { AudioChainIndicator } from "./AudioChainIndicator";
import { createMediaLevel } from "../library/media-level";
import { loadRadioLogo } from "../radio/logo-provider";
import { useLibrary } from "../library/context";
import { RadioPlayerBarView } from "./RadioPlayerBarView";
/** Live radio releases the stream on pause and rejoins the current broadcast on resume. */
export function RadioPlayerBar(props: { playbackView: boolean }) {
  const library = useLibrary(),
    radio = library.radio;
  const level = createMediaLevel(
    () => (radio.status() === "playing" ? radio.station()?.uuid : undefined),
    radio.sample,
  );
  return (
    <RadioPlayerBarView
      audioStatus={() => <AudioChainIndicator />}
      station={radio.station()}
      level={level()}
      playbackView={props.playbackView}
      onNext={
        library.player.radioQueueActive()
          ? () => {
              void library.player.action("next");
            }
          : undefined
      }
      onPrevious={
        library.player.radioQueueActive()
          ? () => {
              void library.player.action("previous");
            }
          : undefined
      }
      loadLogo={loadRadioLogo}
      status={radio.status()}
      error={radio.error() || library.player.mixedQueueError()}
      volume={radio.volume()}
      onPause={radio.pause}
      onResume={() => void radio.resume()}
      onStop={radio.stop}
      onMute={radio.mute}
      onVolume={radio.changeVolume}
    />
  );
}
