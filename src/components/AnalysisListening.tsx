import { createMemo, createResource, onCleanup, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { waveformPath } from "../library/waveform";
import { AnalysisListeningView } from "./AnalysisListeningView";
import { PageLoader } from "./PageLoader";

/** This owner lives across repeated seeks but never across catalogue/session replacement. */
export function AnalysisListening(props: {
  reference: string;
  start: number;
  duration: number;
  savedSpectrum: (() => JSX.Element) | undefined;
  onClose: () => void;
}) {
  const library = useLibrary(),
    player = library.player;
  onCleanup(() => props.onClose());
  const [wave] = createResource(library.waveforms, async (cache) => {
    try {
      return waveformPath(await cache.get(props.reference));
    } catch {
      return undefined;
    }
  });
  const position = () => {
    const state = player.state();
    return state.reference === props.reference &&
      ["playing", "paused", "connecting"].includes(state.status)
      ? player.seekPosition() / 1000
      : undefined;
  };
  return (
    <AnalysisListeningView
      start={props.start}
      duration={props.duration}
      position={position()}
      path={wave.loading ? undefined : wave()}
      failed={!wave.loading && !wave()}
    >
      <Show when={props.savedSpectrum} fallback={<SpectrumPreview reference={props.reference} />}>
        {(render) => render()()}
      </Show>
    </AnalysisListeningView>
  );
}

/** Only request a temporary PNG when the catalogue has no saved spectrogram. */
function SpectrumPreview(props: { reference: string }) {
  const library = useLibrary();
  const reference = createMemo(() => props.reference);
  const controller = new AbortController();
  const [image, { refetch }] = createResource(reference, async (ref) => {
    try {
      const result = await library.originalImage(ref, "spectrum-preview", controller.signal);
      if (controller.signal.aborted) {
        result.dispose?.();
        return;
      }
      return result;
    } catch {
      return undefined;
    }
  });
  onCleanup(() => {
    controller.abort();
    image()?.dispose?.();
  });
  return (
    <Show
      when={!image.loading}
      fallback={<PageLoader inline label={t("Chargement du spectrogramme…")} />}
    >
      <Show
        when={image()?.url}
        fallback={
          <div class="far-hint">
            {t("Aperçu du spectrogramme indisponible.")}{" "}
            <button type="button" class="quiet" onClick={() => void refetch()}>
              {t("Réessayer")}
            </button>
          </div>
        }
      >
        {(url) => <img src={url()} alt={t("Aperçu du spectrogramme")} />}
      </Show>
    </Show>
  );
}
