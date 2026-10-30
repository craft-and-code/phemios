import { t } from "../i18n";
export const maxEqualizerBands = 32;
export const equalizerKinds = [
  "bell",
  "low_shelf",
  "high_shelf",
  "high_pass",
  "low_pass",
  "notch",
] as const;
export interface EqualizerBand {
  enabled: boolean;
  kind: (typeof equalizerKinds)[number];
  frequency_hz: number;
  gain_db: number;
  q: number;
}
export interface EqualizerSettings {
  enabled: boolean;
  band_count: number;
  bands: EqualizerBand[];
}
export const equalizerHasGain = (kind: EqualizerBand["kind"]) =>
  ["bell", "low_shelf", "high_shelf"].includes(kind);
const neutralBand = (frequency_hz = 1000): EqualizerBand => ({
  enabled: true,
  kind: "bell",
  frequency_hz,
  gain_db: 0,
  q: 1,
});
/** UI fallback for old profiles; all processing and response calculations remain in Rust. */
export function defaultEqualizerSettings(): EqualizerSettings {
  return {
    enabled: false,
    band_count: 8,
    bands: [31.25, 62.5, 125, 250, 500, 1000, 4000, 12000].map(neutralBand),
  };
}
/** Validate transport bounds and copy nested settings before retaining an owner-private profile. */
export function parseEqualizerSettings(raw: unknown): EqualizerSettings {
  const value = raw as EqualizerSettings;
  const invalid = () => new Error(t("Égaliseur paramétrique invalide."));
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !["enabled", "band_count", "bands"].includes(k)) ||
    typeof value.enabled !== "boolean" ||
    !Number.isInteger(value.band_count) ||
    value.band_count < 1 ||
    value.band_count > maxEqualizerBands ||
    !Array.isArray(value.bands) ||
    value.bands.length < value.band_count ||
    value.bands.length > maxEqualizerBands
  )
    throw invalid();
  const bands = Array.from(value.bands, (b) => {
    if (
      !b ||
      typeof b !== "object" ||
      Array.isArray(b) ||
      Object.keys(b).some(
        (k) => !["enabled", "kind", "frequency_hz", "gain_db", "q"].includes(k),
      ) ||
      typeof b.enabled !== "boolean" ||
      !equalizerKinds.includes(b.kind) ||
      typeof b.frequency_hz !== "number" ||
      !Number.isFinite(b.frequency_hz) ||
      b.frequency_hz < 10 ||
      b.frequency_hz > 96000 ||
      typeof b.gain_db !== "number" ||
      !Number.isFinite(b.gain_db) ||
      b.gain_db < -24 ||
      b.gain_db > 24 ||
      typeof b.q !== "number" ||
      !Number.isFinite(b.q) ||
      b.q < 0.1 ||
      b.q > 20 ||
      (!equalizerHasGain(b.kind) && b.gain_db !== 0)
    )
      throw invalid();
    return {
      enabled: b.enabled,
      kind: b.kind,
      frequency_hz: b.frequency_hz,
      gain_db: b.gain_db,
      q: b.q,
    };
  });
  return { enabled: value.enabled, band_count: value.band_count, bands };
}
/** Reducing visible bands bypasses them without deleting their saved settings. */
export function resizeEqualizer(value: EqualizerSettings, count: number): EqualizerSettings {
  const next = parseEqualizerSettings(value);
  if (!Number.isInteger(count) || count < 1 || count > maxEqualizerBands)
    throw Error(t("Nombre de bandes invalide."));
  while (next.bands.length < count) next.bands.push(neutralBand());
  next.band_count = count;
  return next;
}
/** Changing shape explicitly clears an inapplicable gain, never an unrelated band. */
export function changeEqualizerBand(
  value: EqualizerSettings,
  index: number,
  patch: Partial<EqualizerBand>,
): EqualizerSettings {
  const next = parseEqualizerSettings(value);
  if (!Number.isInteger(index) || index < 0 || index >= next.band_count)
    throw Error(t("Bande d’égaliseur invalide."));
  const band = { ...next.bands[index]!, ...patch };
  if (patch.kind && !equalizerHasGain(patch.kind)) band.gain_db = 0;
  next.bands[index] = band;
  return parseEqualizerSettings(next);
}
