import { t, locale } from "../i18n";
import { record } from "./track-page";
/** Aède owns DSD support. Source clocks never imply a client-side decoder. */
export interface DsdCapabilities {
  label: string;
  native_pcm: boolean | null;
  listening_rate: number | null;
  measurement_rate: number | null;
  reason: string | null;
}
/** Admit additive server facts while keeping unknown support distinct from refusal. */
export function parseDsdCapabilities(value: unknown): DsdCapabilities {
  const row = record(value);
  const rate = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0;
  if (
    typeof row.label !== "string" ||
    !row.label ||
    !(row.native_pcm === null || typeof row.native_pcm === "boolean") ||
    !(row.reason === null || typeof row.reason === "string") ||
    (row.native_pcm === true
      ? !rate(row.listening_rate) || !rate(row.measurement_rate) || row.reason !== null
      : row.listening_rate !== null ||
        row.measurement_rate !== null ||
        typeof row.reason !== "string")
  )
    throw new Error(t("Capacités DSD Aède invalides."));
  return row as unknown as DsdCapabilities;
}
/** Present source/converted clocks from Aède without reproducing its codec matrix. */
export function dsdFacts(properties: { codec: string; dsd?: DsdCapabilities | null }) {
  if (properties.codec !== "dsd") return null;
  const support = properties.dsd;
  const rate = (value: number | null | undefined) => value?.toLocaleString(locale()) ?? "?";
  if (!support || support.native_pcm === null)
    return {
      label: support?.label ?? "DSD",
      playback: t("Capacités DSD non renseignées par Aède."),
      measurement: "",
      converted: false,
      unavailable: false,
    };
  if (!support.native_pcm)
    return {
      label: support.label,
      playback: t("Conversion native DSD vers PCM indisponible pour ce profil."),
      measurement: t("Analyse et spectrogramme natifs indisponibles pour ce profil."),
      converted: false,
      unavailable: true,
    };
  return {
    label: support.label,
    playback: t("Conversion en PCM à {0} Hz", rate(support.listening_rate)),
    measurement: t("Mesure native en PCM à {0} Hz", rate(support.measurement_rate)),
    converted: true,
    unavailable: false,
  };
}
