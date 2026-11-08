import "./PlaybackDsp.css";
import { Show } from "solid-js";
import { useLibrary } from "../library/context";
import { Icon } from "./Icon";
import { t } from "../i18n";
/** Saved intent is not a claim about a currently prepared audio occurrence. */
export function AlbumDspIndicator(props: { reference: string }) {
  const library = useLibrary();
  return (
    <Show
      when={library.sessionFor(props.reference) && library.annotations[props.reference]?.album_dsp}
    >
      <a
        class="badge album-dsp-indicator"
        href={`#/playback?dsp=${encodeURIComponent(props.reference)}`}
        title={t("Correction EQ et gain enregistrée pour cet album")}
      >
        <Icon name="dsp" /> {t("EQ enregistré")}
      </a>
    </Show>
  );
}
