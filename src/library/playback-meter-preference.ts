import { createSignal } from "solid-js";
import { t } from "../i18n";

export type PlaybackMeterMode = "rms-peak" | "ppm-iia" | "ppm-iib";
const key = "phemios.playback-meter.v1";
const isMode = (value: unknown): value is PlaybackMeterMode =>
  value === "rms-peak" || value === "ppm-iia" || value === "ppm-iib";

/** Device-local presentation choice. A failed write keeps the acknowledged mode. */
export function createPlaybackMeterPreference(storage?: Pick<Storage, "getItem" | "setItem">) {
  const [mode, setMode] = createSignal<PlaybackMeterMode>("rms-peak");
  const [error, setError] = createSignal("");
  try {
    const saved = (storage ?? localStorage).getItem(key);
    if (isMode(saved)) setMode(saved);
  } catch {
    setError(t("Le mode de mesure n’a pas pu être lu."));
  }
  return {
    mode,
    error,
    choose(value: string) {
      if (!isMode(value)) return;
      try {
        (storage ?? localStorage).setItem(key, value);
        setMode(value);
        setError("");
      } catch {
        setError(t("Le mode de mesure n’a pas pu être enregistré."));
      }
    },
  };
}
