import { WaveformSeekView } from "./WaveformSeekView";
import { createWaveformPrefetch } from "../library/waveform-prefetch";
import { cdReference } from "../cd/model";
import { createMemo, createResource } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createWaveformPresentation, waveformReference } from "../library/waveform-presentation";
/** Retains the full envelope on pause; an ordinary keyboard range supplies accessible seeking. */
export function WaveformSeek() {
  const library = useLibrary(),
    player = library.player;
  const cache = library.waveforms;
  const target = createMemo(
    () => {
      const state = player.state();
      const reference = waveformReference(state);
      return reference && !cdReference(reference) ? { reference, cache: cache() } : false;
    },
    undefined,
    {
      equals: (a, b) =>
        a === b || (!!a && !!b && a.reference === b.reference && a.cache === b.cache),
    },
  );
  const [result] = createResource(target, async ({ reference, cache: held }) => {
    try {
      return { waveform: await held.get(reference), reference, cache: held };
    } catch (failure) {
      return { error: String(failure), reference, cache: held };
    }
  });
  createWaveformPrefetch({
    state: player.state,
    queue: player.queue,
    cache,
    ready: () => !result.loading && !!result()?.waveform,
  });
  const duration = () => display().duration_ms || player.state().duration_ms || 0;
  const display = createWaveformPresentation(player.state, () => {
    const state = player.state();
    return cdReference(state.reference)
      ? {
          reference: state.reference,
          ...(state.cd_waveform ? { waveform: state.cd_waveform } : {}),
        }
      : result.latest?.cache === cache()
        ? result.latest
        : undefined;
  });
  return (
    <WaveformSeekView
      state={player.state()}
      path={display().path}
      complete={display().complete}
      duration={duration()}
      position={player.seekPosition()}
      busy={player.busy()}
      loading={result.loading}
      error={display().error}
      title={
        display().error ||
        (player.isCd() ? t("La forme d’onde du CD se construit pendant la lecture.") : undefined)
      }
      onPreview={player.previewSeek}
      onSeek={(value) => void player.seek(value)}
      onClearPreview={player.clearSeekPreview}
    />
  );
}
