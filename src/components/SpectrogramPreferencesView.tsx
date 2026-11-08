import { For, Show } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import {
  defaultSpectrogramSettings,
  parseSpectrogramSettings,
  type SpectrogramSettings,
} from "../library/spectrogram-settings";
import { t } from "../i18n";
/** Pure editor for shared renderer options; persistence belongs to its account host. */
export function SpectrogramPreferencesView(props: {
  value: SpectrogramSettings;
  error: string;
  onChange: (value: SpectrogramSettings) => void;
  onSave: () => void;
}) {
  const hex = (value: readonly number[]) =>
    `#${value.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  function color(index: number, value: string) {
    props.onChange({
      ...props.value,
      colors: props.value.colors.map((c, i) =>
        i === index ? [1, 3, 5].map((n) => Number.parseInt(value.slice(n, n + 2), 16)) : c,
      ),
    });
  }
  return (
    <section class="settings-card spectrogram-preferences">
      <h2>{t("Spectrogrammes")}</h2>
      <p>
        {t(
          "Ces préférences sont synchronisées avec votre compte. Elles s’appliquent aux prochaines générations de spectrogrammes avec Aède, sans modifier le son ni les analyses enregistrées.",
        )}
      </p>
      <div class="settings-actions">
        <label>
          {t("Largeur du graphique (px)")}
          <input
            type="number"
            min="64"
            max="8192"
            step="1"
            value={props.value.width}
            onInput={(e) =>
              props.onChange({ ...props.value, width: e.currentTarget.valueAsNumber })
            }
          />
        </label>
        <label>
          {t("Hauteur du graphique (px)")}
          <input
            type="number"
            min="64"
            max="8192"
            step="1"
            value={props.value.height}
            onInput={(e) =>
              props.onChange({ ...props.value, height: e.currentTarget.valueAsNumber })
            }
          />
        </label>
        <button
          type="button"
          onClick={() => props.onChange({ ...props.value, width: 1200, height: 627 })}
        >
          {t("Standard · 1200 × 627")}
        </button>
        <button
          type="button"
          onClick={() => props.onChange({ ...props.value, width: 1800, height: 940 })}
        >
          {t("Grand · 1800 × 940")}
        </button>
      </div>
      <p class="muted">
        {t(
          "Dimensions du graphique hors marges et légendes. Maximum : 16 777 216 pixels ; de 64 à 8192 pixels par côté.",
        )}
      </p>
      <label>
        {t("Palette")}
        <ChoiceSelect
          label={t("Palette")}
          value={props.value.palette}
          options={(
            [
              ["green", "Vert"],
              ["blue", "Bleu"],
              ["amber", "Ambre"],
              ["violet", "Violet"],
              ["custom", "Personnalisée"],
            ] as const
          ).map(([value, label]) => ({ value, label: t(label) }))}
          onChange={(value) =>
            props.onChange({ ...props.value, palette: value as SpectrogramSettings["palette"] })
          }
        />
      </label>
      <Show when={props.value.palette === "custom"}>
        <div class="settings-actions">
          <For each={props.value.colors.map((_, i) => i)}>
            {(index) => (
              <label>
                {t("Couleur {0}", index + 1)}
                <input
                  type="color"
                  value={hex(props.value.colors[index] ?? [])}
                  onInput={(e) => color(index, e.currentTarget.value)}
                />
              </label>
            )}
          </For>
        </div>
      </Show>
      <p class="muted">
        {t(
          "La palette représente les niveaux, pas un verdict de qualité. Les images existantes restent visibles ; relancez leur génération pour appliquer ces choix.",
        )}
      </p>
      <div class="settings-actions">
        <button type="button" onClick={props.onSave}>
          {t("Enregistrer les réglages")}
        </button>
        <button
          type="button"
          onClick={() => props.onChange(parseSpectrogramSettings(defaultSpectrogramSettings))}
        >
          {t("Réinitialiser")}
        </button>
      </div>
      <Feedback error persistent message={props.error} />
    </section>
  );
}
