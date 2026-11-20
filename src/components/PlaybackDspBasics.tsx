import { createEffect, createMemo, createSignal, createUniqueId, For, onCleanup } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { PlaybackNormalizationSelect } from "./PlaybackNormalizationSelect";
import type { DspSettings } from "../library/audio-preferences";
import { t } from "../i18n";
/** Quick controls update the same renderer profile as the complete shared editor. */
export function PlaybackDspBasics(props: {
  value: DspSettings;
  crossfade: number;
  guardedSamples?: number | undefined;
  disabled: boolean;
  onChange: (value: DspSettings) => void;
  onCrossfade: (value: number) => void;
}) {
  const patch = (value: Partial<DspSettings>) => props.onChange({ ...props.value, ...value });
  const warningId = createUniqueId();
  const [recentClip, setRecentClip] = createSignal(false);
  const guardedSamples = createMemo(() => props.guardedSamples);
  // The engine reports a cumulative count. Only fresh samples extend the warning.
  createEffect((previous: number | undefined) => {
    const count = guardedSamples();
    const increased = count !== undefined && previous !== undefined && count > previous;
    setRecentClip(increased);
    if (increased) {
      const timer = window.setTimeout(() => setRecentClip(false), 4000);
      onCleanup(() => window.clearTimeout(timer));
    }
    return count;
  });
  return (
    <div class="dsp-quick-controls">
      <div class="dsp-normalization">
        <PlaybackNormalizationSelect
          value={props.value.normalize}
          disabled={props.disabled}
          onChange={(normalize) => patch({ normalize })}
        />
        <p class="muted">
          {t(
            "La normalisation rapproche le volume des titres ou des albums, sans modifier leurs fichiers.",
          )}
        </p>
      </div>
      <div class="dsp-slider-grid">
        <For
          each={[
            { key: "bass" as const, title: "Graves" },
            { key: "treble" as const, title: "Aigus" },
            { key: "preamp" as const, title: "Préamplification" },
          ]}
        >
          {(item) => (
            <div>
              <label>
                <span>
                  {t(item.title)} <output>{props.value[item.key]} dB</output>
                </span>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.5"
                  value={props.value[item.key]}
                  aria-label={t(item.title)}
                  aria-valuetext={`${props.value[item.key]} dB`}
                  aria-describedby={item.key === "preamp" && recentClip() ? warningId : undefined}
                  disabled={props.disabled}
                  title={t("Double-cliquez pour remettre à zéro")}
                  onInput={(e) => patch({ [item.key]: Number(e.currentTarget.value) })}
                  onDblClick={() => patch({ [item.key]: 0 })}
                />
              </label>
              {item.key === "preamp" && (
                <div id={warningId} role="status" class="dsp-preamp-warning">
                  {recentClip() ? t("Écrêtage détecté. Baissez le préampli.") : null}
                </div>
              )}
            </div>
          )}
        </For>
      </div>
      <p class="muted">
        {t(
          "Les graves et les aigus agissent sur leur zone de fréquences. Le préampli règle le niveau général. Double-cliquez sur une réglette pour la remettre à zéro.",
        )}
      </p>
      <details class="dsp-quick-more">
        <summary>{t("Casque, protection et enchaînements")}</summary>
        <div class="dsp-slider-grid">
          <label>
            <span>
              {t("Crossfeed casque")}{" "}
              <output>{Math.round((props.value.crossfeed ?? 0) * 100)} %</output>
            </span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={props.value.crossfeed ?? 0}
              aria-label={t("Crossfeed casque")}
              disabled={props.disabled}
              onChange={(e) => patch({ crossfeed: Number(e.currentTarget.value) })}
            />
          </label>
          <label>
            <span>
              {t("Fondu entre les morceaux")}{" "}
              <output>{props.crossfade ? `${props.crossfade / 1000} s` : t("Désactivé")}</output>
            </span>
            <input
              type="range"
              min="0"
              max="10000"
              step="500"
              value={props.crossfade}
              aria-label={t("Fondu entre les morceaux")}
              disabled={props.disabled}
              onInput={(e) => props.onCrossfade(Number(e.currentTarget.value))}
            />
          </label>
        </div>
        <p class="muted">
          {t(
            "Le crossfeed rapproche l’écoute au casque d’une écoute sur enceintes. À 0 %, il est désactivé. Le fondu fait se chevaucher deux morceaux.",
          )}
        </p>
        <CheckboxRow
          checked={props.value.true_peak ?? false}
          disabled={props.disabled}
          onChange={(e) =>
            patch({ true_peak: e.currentTarget.checked, ceiling_db: props.value.ceiling_db ?? -1 })
          }
        >
          {t("Protection true peak et marge préventive")}
        </CheckboxRow>
        <label>
          <span>
            {t("Plafond")} <output>{props.value.ceiling_db ?? -1} dBTP</output>
          </span>
          <input
            type="range"
            min="-24"
            max="-0.1"
            step="0.1"
            value={props.value.ceiling_db ?? -1}
            aria-label={t("Plafond")}
            disabled={props.disabled || !props.value.true_peak}
            onChange={(e) => patch({ ceiling_db: Number(e.currentTarget.value) })}
          />
        </label>
        <p class="muted">
          {t(
            "La protection limite les crêtes pour éviter la saturation. Une réserve interne supplémentaire de 0,5 dB sécurise le plafond.",
          )}
        </p>
      </details>
    </div>
  );
}
