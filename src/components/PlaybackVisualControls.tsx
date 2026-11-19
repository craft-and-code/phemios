import "./PlaybackDsp.css";
import { For } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { LyricsIcon } from "./LyricsIcon";
import type { PlaybackPresentation } from "../visualizer/layers";
/** Overlay controls leave scene geometry unchanged; one frequency action cycles all band modes. */
export function PlaybackVisualControls(props: {
  globalSettings?: boolean | undefined;
  albumCorrection?: boolean | undefined;
  correctionBypassed?: boolean | undefined;
  scene: PlaybackPresentation;
  lyricsVisible: boolean;
  synced: boolean | undefined;
  spectrum: boolean;
  barStyle: "gradient" | "terminal";
  bandsAvailable: boolean;
  onScene: (scene: PlaybackPresentation) => void;
  onLyrics: () => void;
  onBands: () => void;
}) {
  const bandsLabel = () =>
    !props.spectrum
      ? t("Afficher les fréquences")
      : props.barStyle === "gradient"
        ? t("Barres du terminal Aède")
        : t("Masquer les fréquences");
  return (
    <div
      onWheel={(event) => {
        if (event.currentTarget.scrollHeight <= event.currentTarget.clientHeight)
          event.preventDefault();
        event.stopPropagation();
      }}
      class="scene-controls"
    >
      <For
        each={[
          { id: "dsp" as const, icon: "dsp", label: t("Réglages DSP") },
          { id: "cover" as const, icon: "disc", label: t("Pochette et détails de lecture") },
          { id: "floating" as const, icon: "sparkles", label: t("Paroles flottantes") },
          { id: "sphere" as const, icon: "globe", label: t("Sphère") },
          { id: "waves" as const, icon: "wave", label: t("Vagues") },
          { id: "landscape" as const, icon: "landscape", label: t("Relief") },
        ]}
      >
        {(item) => (
          <button
            class="icon-button quiet"
            classList={{ "dsp-correction-control": item.id === "dsp" }}
            title={
              item.id === "dsp" && props.albumCorrection
                ? `${item.label} · ${t(props.correctionBypassed ? "Correction d’album enregistrée, non utilisée par cette sortie" : "Correction d’album enregistrée")}`
                : item.id === "dsp" && props.globalSettings
                  ? `${item.label} · ${t(props.correctionBypassed ? "Réglages DSP globaux enregistrés, non utilisés avec cette sortie" : "Réglages DSP globaux enregistrés")}`
                  : item.label
            }
            aria-label={item.label}
            aria-pressed={props.scene === item.id}
            onClick={() => props.onScene(props.scene === item.id ? "off" : item.id)}
          >
            <Icon name={item.icon} />
            <span
              class="dsp-correction-dot"
              hidden={item.id !== "dsp" || !(props.albumCorrection || props.globalSettings)}
              aria-hidden="true"
            />
          </button>
        )}
      </For>
      <button
        class="icon-button quiet"
        title={t("Afficher ou masquer les paroles")}
        aria-label={t("Afficher ou masquer les paroles")}
        aria-pressed={props.lyricsVisible}
        disabled={props.scene === "dsp" || props.scene === "cover"}
        onClick={props.onLyrics}
      >
        {props.synced === undefined ? <Icon name="lyrics" /> : <LyricsIcon synced={props.synced} />}
      </button>
      <button
        class="icon-button quiet"
        title={bandsLabel()}
        aria-label={bandsLabel()}
        aria-pressed={props.spectrum}
        disabled={!props.bandsAvailable || props.scene === "dsp" || props.scene === "cover"}
        onClick={props.onBands}
      >
        <Icon name={props.spectrum && props.barStyle === "terminal" ? "terminal" : "spectrum"} />
      </button>
    </div>
  );
}
