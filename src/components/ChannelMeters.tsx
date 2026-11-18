import { For, Show } from "solid-js";
import { t } from "../i18n";
import type { PlaybackMeterMode } from "../library/playback-meter-preference";

const decibels = (amplitude: number) => (amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity);
const restrict = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const alignmentDbfs = -18;
const ppmScaleEnd = 12;
const fullScaleRelative = -alignmentDbfs;
const ppmTicks = [-12, -10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 9, 10, 12];
const bbcUnits = (relativeDb: number) => 4 + relativeDb / 4;
const signed = (value: number, digits = 0) => {
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded).toFixed(digits)}`;
};

/** The PPM scales share native Type II observations and remap only the markings. */
export function ChannelMeters(props: {
  levels: readonly number[];
  ppmLevels?: readonly number[] | undefined;
  mode: PlaybackMeterMode;
  mono: boolean;
  available: boolean;
  clipping?: boolean;
}) {
  const ppm = () => props.mode !== "rms-peak";
  const bbc = () => props.mode === "ppm-iia";
  const min = () => (ppm() ? -12 : -60);
  const max = () => (ppm() ? fullScaleRelative : 0);
  const warning = () => (bbc() ? 8 : 9);
  const percent = (value: number) =>
    ((restrict(value, min(), max()) - min()) / (max() - min())) * 100;
  const broadband = (channel: number) =>
    ppm()
      ? decibels(Math.min(1, props.ppmLevels?.[channel] ?? 0)) - alignmentDbfs
      : decibels(props.levels[2 * channel] ?? 0);
  const peak = (channel: number) => decibels(props.levels[2 * channel + 1] ?? 0);
  const ppmValue = (relativeDb: number) => (bbc() ? bbcUnits(relativeDb) : relativeDb);
  const valueText = (channel: number) => {
    if (!ppm())
      return Number.isFinite(peak(channel))
        ? `${Math.max(-60, peak(channel)).toFixed(1)} dBFS`
        : "−∞ dBFS";
    const relative = broadband(channel);
    if (relative < -12) return bbc() ? "‹1 PPM" : "‹−12 dBr";
    if (bbc())
      return relative > ppmScaleEnd
        ? `${signed(relative + alignmentDbfs, 1)} dBFS`
        : `${bbcUnits(relative).toFixed(1)} PPM`;
    return `${signed(relative, 1)} dBr`;
  };
  return (
    <section class="channel-meters" aria-label={t("Niveaux audio")}>
      <small class="muted">
        {bbc()
          ? t("PPM IIa (BBC) · signal PCM")
          : ppm()
            ? t("PPM IIb (EBU) · signal PCM")
            : t("RMS et crêtes · première paire de canaux")}
      </small>
      <Show
        when={props.available && (!ppm() || props.ppmLevels !== undefined)}
        fallback={<p class="muted">{t("Mesure de niveau indisponible pour cette sortie.")}</p>}
      >
        <For each={props.mono ? [0] : [0, 1]}>
          {(channel) => (
            <div class="channel-meter">
              <span>{props.mono ? t("Mono") : channel === 0 ? t("Gauche") : t("Droite")}</span>
              <span
                class="channel-meter-track"
                data-ppm={ppm() ? "true" : undefined}
                data-overload={ppm() && broadband(channel) > warning() ? "true" : undefined}
                style={ppm() ? { "--ppm-warning": `${percent(warning())}%` } : undefined}
                role="meter"
                aria-label={
                  props.mono
                    ? t("Niveau mono")
                    : channel === 0
                      ? t("Niveau gauche")
                      : t("Niveau droit")
                }
                aria-valuemin={ppmValue(min())}
                aria-valuemax={ppmValue(max())}
                aria-valuenow={ppmValue(restrict(broadband(channel), min(), max()))}
                aria-valuetext={
                  bbc() && broadband(channel) > ppmScaleEnd
                    ? t("Au-delà de 7 PPM · {0}", valueText(channel))
                    : ppm()
                      ? valueText(channel)
                      : undefined
                }
              >
                <i style={{ "clip-path": `inset(0 ${100 - percent(broadband(channel))}% 0 0)` }} />
                <Show when={!ppm()}>
                  <b style={{ left: `${Math.min(99.4, percent(peak(channel)))}%` }} />
                </Show>
              </span>
              <output>{valueText(channel)}</output>
            </div>
          )}
        </For>
        <Show
          when={ppm()}
          fallback={
            <div class="channel-meter-scale">
              <span>−60</span>
              <span>−24</span>
              <span>−12</span>
              <span>0 dBFS</span>
            </div>
          }
        >
          <div class="channel-meter-scale programme-meter-scale" aria-hidden="true">
            <For
              each={[
                ...(bbc() ? ppmTicks.filter((tick) => tick % 4 === 0) : ppmTicks),
                fullScaleRelative,
              ]}
            >
              {(tick) => (
                <span
                  data-permitted={tick === warning() ? "true" : undefined}
                  style={{ "inset-inline-start": `${percent(tick)}%` }}
                >
                  {tick === fullScaleRelative ? (
                    <span class="programme-meter-full-scale">0 dBFS</span>
                  ) : tick % 4 === 0 ? (
                    bbc() ? (
                      bbcUnits(tick)
                    ) : tick === 0 ? (
                      "Test"
                    ) : (
                      signed(tick)
                    )
                  ) : (
                    ""
                  )}
                </span>
              )}
            </For>
          </div>
        </Show>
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
