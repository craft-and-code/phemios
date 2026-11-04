import { t } from "../i18n";
const labels = {
  album: ["Albums", "Album"],
  ep: ["EP", "EP"],
  single: ["Singles", "Single"],
  live: ["Live", "Live"],
  compilation: ["Compilations", "Compilation"],
  soundtrack: ["Bandes originales", "Bande originale"],
  remix: ["Remixes", "Remix"],
  demo: ["Démos", "Démo"],
  broadcast: ["Diffusions", "Diffusion"],
  other: ["Autres", "Autre"],
  unknown: ["Type non renseigné", "Type non renseigné"],
} as const;
/** Categories are supplied by Aède; presentation never guesses from titles or track counts. */
export type ReleaseCategory = keyof typeof labels;
export const releaseCategories = Object.keys(labels) as ReleaseCategory[];
export function parseReleaseCategory(raw: unknown): ReleaseCategory {
  if (typeof raw !== "string" || !Object.hasOwn(labels, raw))
    throw new Error(t("Champ Aède invalide."));
  return raw as ReleaseCategory;
}
export function releaseCategoryLabel(category: ReleaseCategory, singular = false): string {
  return t(labels[category][singular ? 1 : 0]);
}
/** Ordinary albums and missing legacy types do not gain a redundant or guessed badge. */
export function releaseCategoryDetail(category: ReleaseCategory | undefined): string {
  return category && category !== "album" && category !== "unknown"
    ? releaseCategoryLabel(category, true)
    : "";
}
