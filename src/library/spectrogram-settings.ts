import { t } from "../i18n";
export interface SpectrogramSettings {
  width: number;
  height: number;
  palette: "green" | "blue" | "amber" | "violet" | "custom";
  colors: number[][];
}
export const defaultSpectrogramSettings: SpectrogramSettings = {
  width: 1200,
  height: 627,
  palette: "green",
  colors: [
    [106, 130, 52],
    [216, 243, 106],
  ],
};
/** Validate portable preferences; the shared engine repeats admission before allocating or decoding. */
export function parseSpectrogramSettings(raw: unknown): SpectrogramSettings {
  const value = raw as SpectrogramSettings;
  if (
    !value ||
    !Number.isInteger(value.width) ||
    !Number.isInteger(value.height) ||
    value.width < 64 ||
    value.width > 8192 ||
    value.height < 64 ||
    value.height > 8192 ||
    value.width * value.height > 16777216 ||
    !["green", "blue", "amber", "violet", "custom"].includes(value.palette) ||
    !Array.isArray(value.colors) ||
    value.colors.length < 1 ||
    value.colors.length > 3 ||
    value.colors.some(
      (color) =>
        !Array.isArray(color) ||
        color.length !== 3 ||
        color.some((v) => !Number.isInteger(v) || v < 0 || v > 255),
    )
  )
    throw Error(t("Dimensions ou couleurs de spectrogramme invalides."));
  return {
    width: value.width,
    height: value.height,
    palette: value.palette,
    colors: value.colors.map((color) => [...color]),
  };
}
/** Older engines may keep defaults; a chosen nondefault style must never be silently ignored. */
export function spectrogramJobSettings(
  capabilities: readonly string[],
  value: SpectrogramSettings,
): SpectrogramSettings | undefined {
  const settings = parseSpectrogramSettings(value);
  if (capabilities.includes("spectrogram_preferences_v1")) return settings;
  if (JSON.stringify(settings) !== JSON.stringify(defaultSpectrogramSettings))
    throw Error(t("Mettez à jour Aède pour utiliser les dimensions et couleurs choisies."));
  return undefined;
}
