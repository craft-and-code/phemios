import { createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import {
  changeEqualizerBand,
  defaultEqualizerSettings,
  equalizerHasGain,
  equalizerKinds,
  maxEqualizerBands,
  resizeEqualizer,
  type EqualizerBand,
  type EqualizerSettings,
} from "../library/parametric-equalizer";
/** This editor only changes a captured profile; all audio filtering is shared Rust. */
export function ParametricEqualizerSettings(props: {
  value: EqualizerSettings;
  disabled: boolean;
  onChange: (value: EqualizerSettings) => void;
}) {
  const [error, setError] = createSignal("");
  const commit = (operation: () => EqualizerSettings) => {
    try {
      const value = operation();
      setError("");
      props.onChange(value);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Égaliseur paramétrique invalide."));
    }
  };
  const update = (index: number, patch: Partial<EqualizerBand>) =>
    commit(() => changeEqualizerBand(props.value, index, patch));
  const name = (kind: EqualizerBand["kind"]) =>
    ({
      bell: t("Cloche"),
      low_shelf: t("Plateau grave"),
      high_shelf: t("Plateau aigu"),
      high_pass: t("Passe-haut"),
      low_pass: t("Passe-bas"),
      notch: t("Coupe-bande"),
    })[kind];
  return (
    <fieldset class="settings-equalizer" disabled={props.disabled}>
      <legend>{t("Égaliseur paramétrique")}</legend>
      <label>
        <input
          type="checkbox"
          checked={props.value.enabled}
          onChange={(e) => commit(() => ({ ...props.value, enabled: e.currentTarget.checked }))}
        />
        {t("Activer l’égaliseur")}
      </label>
      <label>
        {t("Nombre de bandes")}
        <select
          value={props.value.band_count}
          onChange={(e) => {
            const count = Number(e.currentTarget.value);
            commit(() => resizeEqualizer(props.value, count));
          }}
        >
          <For each={Array.from({ length: maxEqualizerBands }, (_, i) => i + 1)}>
            {(count) => <option value={count}>{count}</option>}
          </For>
        </select>
      </label>
      <p class="muted">
        {t(
          "Les bandes masquées sont conservées et ne sont pas appliquées. Les changements prennent effet à la prochaine ouverture de sortie.",
        )}
      </p>
      <For each={Array.from({ length: props.value.band_count }, (_, i) => i)}>
        {(index) => {
          const band = () => props.value.bands[index]!;
          return (
            <fieldset class="settings-equalizer-band" disabled={!props.value.enabled}>
              <legend>{t("Bande {0}", index + 1)}</legend>
              <label>
                <input
                  type="checkbox"
                  checked={band().enabled}
                  onChange={(e) => update(index, { enabled: e.currentTarget.checked })}
                />
                {t("Activer la bande {0}", index + 1)}
              </label>
              <label>
                {t("Type")}
                <select
                  aria-label={t("Type de la bande {0}", index + 1)}
                  value={band().kind}
                  onChange={(e) =>
                    update(index, { kind: e.currentTarget.value as EqualizerBand["kind"] })
                  }
                >
                  <For each={equalizerKinds}>
                    {(kind) => <option value={kind}>{name(kind)}</option>}
                  </For>
                </select>
              </label>
              <label>
                {t("Fréquence (Hz)")}
                <input
                  aria-label={t("Fréquence de la bande {0} (Hz)", index + 1)}
                  type="number"
                  min="10"
                  max="96000"
                  step="any"
                  value={band().frequency_hz}
                  onChange={(e) => update(index, { frequency_hz: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                {t("Gain (dB)")}
                <input
                  aria-label={t("Gain de la bande {0} (dB)", index + 1)}
                  type="number"
                  min="-24"
                  max="24"
                  step="any"
                  disabled={!equalizerHasGain(band().kind)}
                  value={band().gain_db}
                  onChange={(e) => update(index, { gain_db: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                {t("Q")}
                <input
                  aria-label={t("Q de la bande {0}", index + 1)}
                  type="number"
                  min="0.1"
                  max="20"
                  step="any"
                  value={band().q}
                  onChange={(e) => update(index, { q: e.currentTarget.valueAsNumber })}
                />
              </label>
            </fieldset>
          );
        }}
      </For>
      <p class="muted">
        {t(
          "Q élevé : correction plus étroite. La fréquence active doit rester sous la moitié de la fréquence de sortie.",
        )}
      </p>
      <button type="button" onClick={() => commit(() => defaultEqualizerSettings())}>
        {t("Réinitialiser l’égaliseur")}
      </button>
      <Show when={error()}>
        <p role="alert">{error()}</p>
      </Show>
    </fieldset>
  );
}
