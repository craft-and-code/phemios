import { AudioChainIndicator } from "./AudioChainIndicator";
import { useLibrary } from "../library/context";
import { DvdPlayerBarView } from "./DvdPlayerBarView";
/** Bind the DVD footer to its owned transport without changing the retained music queue. */
export function DvdPlayerBar() {
  const library = useLibrary(),
    dvd = library.dvd;
  return (
    <DvdPlayerBarView
      audioStatus={() => <AudioChainIndicator />}
      media={dvd.selection()?.media}
      source={dvd.selection()?.token}
      busy={dvd.busy()}
      error={dvd.error()}
      volume={library.player.state().volume}
      unmutedVolume={library.player.unmutedVolume()}
      onPause={dvd.pause}
      onResume={dvd.resume}
      onStop={dvd.stop}
      onSeek={(position) => dvd.control({ kind: "seek", position_ms: position })}
      onVolume={dvd.volume}
    />
  );
}
