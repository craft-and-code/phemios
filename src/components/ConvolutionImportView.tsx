import { Show } from "solid-js";
import { t } from "../i18n";
import type { PlaybackState } from "../library/playback-state";
export function ConvolutionImportView(props: {
  impulse: PlaybackState["convolution"];
  disabled: boolean;
  onImport: () => void;
  onRemove: () => void;
}) {
  return (
    <details class="dsp-impulse-editor">
      <summary>{t("Filtre de convolution WAV ou FLAC")}</summary>
      <p>
        {t(
          "Importez un filtre préparé pour vos enceintes ou votre casque. Un filtre de correction est distinct d’une mesure brute de la pièce.",
        )}
      </p>
      <Show
        when={props.impulse}
        fallback={<p class="muted">{t("Aucune réponse impulsionnelle sélectionnée.")}</p>}
      >
        {(ir) => (
          <>
            <Show when={ir().name}>
              <p>{ir().name}</p>
            </Show>
            <p>
              {t("Réponse FIR : {0} coefficients · {1} Hz", ir().frames, ir().sample_rate)} ·{" "}
              {ir().channels === 1 ? t("Mono") : t("Stéréo")}
            </p>
          </>
        )}
      </Show>
      <div class="settings-actions">
        <button type="button" disabled={props.disabled} onClick={props.onImport}>
          {t("Importer un filtre de convolution…")}
        </button>
        <button type="button" disabled={props.disabled || !props.impulse} onClick={props.onRemove}>
          {t("Retirer la réponse")}
        </button>
      </div>
      <p class="muted">
        {t(
          "Le filtre WAV ou FLAC conserve son gain et son délai. Il est adapté à la fréquence de sortie, avec une limite de 65 536 coefficients par canal.",
        )}
      </p>
    </details>
  );
}
