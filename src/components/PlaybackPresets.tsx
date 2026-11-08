import { createPlaybackDspScope } from "./playback-dsp-scope";
import { PresetLibrary } from "../../packages/ui";
import { isNative, playbackPresets } from "../platform/desktop";
import { useLibrary } from "../library/context";
import { presetLabels } from "./preset-labels";
/** One renderer-owned preset library; native Rust owns profiles and persistence. */
export function PlaybackPresets() {
  const library = useLibrary();
  const scope = createPlaybackDspScope(library.player);
  return (
    <PresetLibrary
      value={scope()}
      disabled={
        !isNative() ||
        library.player.busy() ||
        library.player.isCd() ||
        library.player.policy() !== "dsp" ||
        library.player.device() === "@hqplayer"
      }
      call={playbackPresets}
      read={() => library.player.readProfile()}
      commit={(profile) => library.player.chooseProfile(profile)}
      labels={presetLabels()}
    />
  );
}
