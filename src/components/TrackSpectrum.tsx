import { createEffect, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { SpectrumDownload } from "./SpectrumDownload";
import { TrackResultPanel } from "./TrackResultPanel";

/** The same saved picture can appear next to a marker or in the standalone disclosure. */
export function TrackSpectrum(props: {
  id: string;
  track: { reference: string; title: string };
  visible: boolean;
}) {
  const library = useLibrary();
  createEffect(() => {
    if (props.visible) void library.warmImage(props.track.reference, "spectrum");
  });
  return (
    <Show when={props.visible}>
      <TrackResultPanel
        id={`${props.id}-spectrum`}
        title={t("Spectrogramme")}
        framed
        actions={<SpectrumDownload reference={props.track.reference} />}
      >
        <Show
          when={library.image(props.track.reference, "spectrum")}
          fallback={
            <Show when={!library.imageError(props.track.reference, "spectrum")}>
              <PageLoader inline label={t("Chargement du spectrogramme…")} />
            </Show>
          }
        >
          {(url) => (
            <img class="spectrum" src={url()} alt={t("Spectrogramme de {0}", props.track.title)} />
          )}
        </Show>
        <Show when={library.imageError(props.track.reference, "spectrum")}>
          <Feedback
            error
            persistent
            message={library.imageError(props.track.reference, "spectrum") ?? ""}
          />
        </Show>
      </TrackResultPanel>
    </Show>
  );
}
