import { For, Show } from "solid-js";
import { t } from "../i18n";
/** Native callback RMS/peaks only. The first stereo pair remains explicit for wider output. */
export function ChannelMeters(props: {
  levels: readonly number[];
  mono: boolean;
  available: boolean;
  clipping?: boolean;
}) {
  const db = (value: number) => (value > 0 ? Math.max(-60, 20 * Math.log10(value)) : -60);
  const percent = (value: number) => Math.min(100, Math.max(0, ((db(value) + 60) / 60) * 100));
  return (
    <section class="channel-meters" aria-label={t("Niveaux audio")}>
      <small class="muted">
        {t("RMS et crêtes avant le volume local · première paire de canaux")}
      </small>
      <Show
        when={props.available}
        fallback={<p class="muted">{t("Mesure de niveau indisponible pour cette sortie.")}</p>}
      >
        <For each={props.mono ? [0] : [0, 1]}>
          {(channel) => (
            <div class="channel-meter">
              <span>{props.mono ? t("Mono") : channel === 0 ? t("Gauche") : t("Droite")}</span>
              <span
                class="channel-meter-track"
                role="meter"
                aria-label={
                  props.mono
                    ? t("Niveau mono")
                    : channel === 0
                      ? t("Niveau gauche")
                      : t("Niveau droit")
                }
                aria-valuemin={-60}
                aria-valuemax={0}
                aria-valuenow={Math.min(0, db(props.levels[channel * 2] ?? 0))}
              >
                <i
                  style={{
                    "clip-path": `inset(0 ${100 - percent(props.levels[channel * 2] ?? 0)}% 0 0)`,
                  }}
                />
                <b
                  style={{
                    left: `${Math.min(99.4, percent(props.levels[channel * 2 + 1] ?? 0))}%`,
                  }}
                />
              </span>
              <output>
                {(props.levels[channel * 2 + 1] ?? 0) > 0
                  ? `${db(props.levels[channel * 2 + 1]!).toFixed(1)} dBFS`
                  : "−∞ dBFS"}
              </output>
            </div>
          )}
        </For>
        <div class="channel-meter-scale">
          <span>−60</span>
          <span>−24</span>
          <span>−12</span>
          <span>0 dBFS</span>
        </div>
        <p
          class="notice channel-meter-warning"
          classList={{ "is-hidden": !props.clipping }}
          aria-hidden={!props.clipping}
        >
          {t("Saturation détectée avant la protection de sortie.")}
        </p>
      </Show>
    </section>
  );
}
