import { t } from "../i18n";

const hexColor = /^#[0-9a-f]{6}$/i;
const defaultInks = new Map([
  ["energy", "--caution"],
  ["calm", "--success"],
  ["focus", "#bba8e9"],
]);

export function moodInk(id: string): string {
  const ink = defaultInks.get(id) ?? "--muted";
  return ink.startsWith("--") ? `var(${ink})` : ink;
}

/** Custom card colours are optional account presentation settings, separate from matching rules. */
export function parseMoodColors(value: unknown): Map<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(t("Couleurs d’ambiance invalides."));
  const rows = Object.entries(value);
  const encoder = new TextEncoder();
  if (rows.length > 41 || encoder.encode(JSON.stringify(value)).length > 8192)
    throw new Error(t("Couleurs d’ambiance invalides."));
  const colors = new Map<string, string>();
  for (const [id, color] of rows) {
    if (
      !id ||
      encoder.encode(id).length > 128 ||
      typeof color !== "string" ||
      !hexColor.test(color)
    )
      throw new Error(t("Couleurs d’ambiance invalides."));
    colors.set(id, color.toLowerCase());
  }
  return colors;
}
