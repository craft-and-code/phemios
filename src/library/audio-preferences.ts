import { t } from "../i18n";
import { parseEqualizerSettings, type EqualizerSettings } from "./parametric-equalizer";
export const audioPreferenceKey = "phemios.audio.v1";
export interface DspSettings {
  equalizer?: EqualizerSettings;
  true_peak?: boolean;
  ceiling_db?: number;
  crossfeed?: number;
  normalize: "off" | "track" | "album";
  bass: number;
  treble: number;
  preamp: number;
}
export const defaultDspSettings: DspSettings = {
  normalize: "album",
  bass: 0,
  treble: 0,
  preamp: 0,
};
/** Validate the complete native music profile before saving or sending it. */
export function parseDspSettings(value: unknown): DspSettings {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error(t("Réglages DSP invalides."));
  const v = value as DspSettings;
  if (
    Object.keys(v).some(
      (k) =>
        ![
          "normalize",
          "bass",
          "treble",
          "preamp",
          "true_peak",
          "ceiling_db",
          "crossfeed",
          "equalizer",
        ].includes(k),
    ) ||
    !["off", "track", "album"].includes(v.normalize) ||
    (v.true_peak !== undefined && typeof v.true_peak !== "boolean") ||
    (v.ceiling_db !== undefined &&
      (typeof v.ceiling_db !== "number" ||
        !Number.isFinite(v.ceiling_db) ||
        v.ceiling_db < -24 ||
        v.ceiling_db > -0.1)) ||
    (v.crossfeed !== undefined &&
      (typeof v.crossfeed !== "number" ||
        !Number.isFinite(v.crossfeed) ||
        v.crossfeed < 0 ||
        v.crossfeed > 1)) ||
    [v.bass, v.treble, v.preamp].some(
      (n) => typeof n !== "number" || !Number.isFinite(n) || n < -12 || n > 12,
    )
  )
    throw Error(t("Réglages DSP invalides."));
  return {
    normalize: v.normalize,
    bass: v.bass,
    treble: v.treble,
    preamp: v.preamp,
    ...(v.equalizer === undefined ? {} : { equalizer: parseEqualizerSettings(v.equalizer) }),
    ...(v.true_peak === undefined ? {} : { true_peak: v.true_peak }),
    ...(v.ceiling_db === undefined ? {} : { ceiling_db: v.ceiling_db }),
    ...(v.crossfeed === undefined ? {} : { crossfeed: v.crossfeed }),
  };
}
export interface AudioPreferences {
  rampMs?: number;
  dsdPcmRate?: number;
  assumeAlacLayout?: boolean;
  dsp?: DspSettings;
  volume: number;
  crossfadeMs: number;
  repeat: "off" | "one" | "all";
  policy: "dsp" | "without-effects";
}
export const defaultAudioPreferences: AudioPreferences = {
  volume: 0.5,
  crossfadeMs: 0,
  repeat: "off",
  policy: "without-effects",
};
/** Only bounded non-secret transport policies synchronize with the account. */
export function parseAudioPreferences(raw: string | null): AudioPreferences {
  if (raw === null) return { ...defaultAudioPreferences };
  const value = JSON.parse(raw) as AudioPreferences;
  if (
    !value ||
    (value.rampMs !== undefined &&
      (!Number.isInteger(value.rampMs) || value.rampMs < 0 || value.rampMs > 100)) ||
    (value.dsdPcmRate !== undefined && ![88200, 176400, 352800].includes(value.dsdPcmRate)) ||
    (value.assumeAlacLayout !== undefined && typeof value.assumeAlacLayout !== "boolean") ||
    typeof value !== "object" ||
    !Number.isInteger(value.crossfadeMs) ||
    value.crossfadeMs < 0 ||
    value.crossfadeMs > 10000 ||
    !["off", "one", "all"].includes(value.repeat) ||
    !["dsp", "without-effects"].includes(value.policy) ||
    (value.volume !== undefined &&
      (typeof value.volume !== "number" ||
        !Number.isFinite(value.volume) ||
        value.volume < 0 ||
        value.volume > 1))
  )
    throw Error(t("Préférences de lecture invalides."));
  return {
    ...(value.dsdPcmRate === undefined ? {} : { dsdPcmRate: value.dsdPcmRate }),
    ...(value.rampMs === undefined ? {} : { rampMs: value.rampMs }),
    crossfadeMs: value.crossfadeMs,
    repeat: value.repeat,
    policy: value.policy,
    volume: value.volume ?? 0.5,
    ...(value.assumeAlacLayout === undefined ? {} : { assumeAlacLayout: value.assumeAlacLayout }),
    ...(value.dsp === undefined ? {} : { dsp: parseDspSettings(value.dsp) }),
  };
}
