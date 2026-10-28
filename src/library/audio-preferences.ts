import { t } from "../i18n";
export const audioPreferenceKey = "phemios.audio.v1";
export interface DspSettings {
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
    Object.keys(v).some((k) => !["normalize", "bass", "treble", "preamp"].includes(k)) ||
    !["off", "track", "album"].includes(v.normalize) ||
    [v.bass, v.treble, v.preamp].some(
      (n) => typeof n !== "number" || !Number.isFinite(n) || n < -12 || n > 12,
    )
  )
    throw Error(t("Réglages DSP invalides."));
  return { normalize: v.normalize, bass: v.bass, treble: v.treble, preamp: v.preamp };
}
export interface AudioPreferences {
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
    crossfadeMs: value.crossfadeMs,
    repeat: value.repeat,
    policy: value.policy,
    volume: value.volume ?? 0.5,
    ...(value.dsp === undefined ? {} : { dsp: parseDspSettings(value.dsp) }),
  };
}
