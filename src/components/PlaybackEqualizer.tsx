import { EqualizerEditor } from "../../packages/ui";
import { useLibrary } from "../library/context";
import { createPlaybackDspScope } from "./playback-dsp-scope";
import { isNative, playbackProfile } from "../platform/desktop";
import { createEqualizerLabels } from "./equalizer-labels";
/** The common renderer edits complete Aède profiles; this host only supplies its owner. */
export function PlaybackEqualizer() {
  const library = useLibrary();
  const scope = createPlaybackDspScope({
    dsp: () => null,
    profileRevision: library.player.equalizerRevision,
  });
  const label = createEqualizerLabels();
  return (
    <EqualizerEditor
      embedded
      live
      audio={{
        get playing() {
          return library.player.state().status === "playing";
        },
        get levels() {
          return library.player.state().levels;
        },
      }}
      scope={scope()}
      scopeOwner={scope().owner}
      disabled={
        !isNative() ||
        library.player.busy() ||
        library.player.isCd() ||
        library.player.policy() !== "dsp" ||
        library.player.device() === "@hqplayer"
      }
      read={() => library.player.readProfile()}
      inspect={(text, rate) => playbackProfile(text, null, rate)}
      operate={(text, operation) => playbackProfile(text, null, null, operation)}
      commit={(text, baseline, rate) =>
        baseline === undefined
          ? library.player.chooseProfile(text)
          : library.player.chooseProfileEdit(text, baseline, rate)
      }
      label={label}
    />
  );
}
