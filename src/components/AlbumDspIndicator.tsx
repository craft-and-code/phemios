import { useLibrary } from "../library/context";
import { DspIndicator } from "./DspIndicator";
/** Account-owned album corrections and local listening settings remain distinct. */
export function AlbumDspIndicator(props: { reference: string }) {
  const library = useLibrary(),
    player = library.player;
  return (
    <DspIndicator
      reference={props.reference}
      saved={
        !!(library.sessionFor(props.reference) && library.annotations[props.reference]?.album_dsp)
      }
      global={false}
      bypassed={player.policy() !== "dsp" || player.device() === "@hqplayer" || player.isCd()}
    />
  );
}
