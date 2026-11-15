import { t } from "../i18n";

export type LogoOrigin =
  | { provider: "manual" | "fanart" }
  | { provider: "commons"; attribution: { author: string; license: string } };

export function logoResultMessage(result: LogoOrigin | null, name: string) {
  if (result === null) return t("Aucun logo trouvé pour {0}.", name);
  if (
    !result ||
    !["manual", "fanart", "commons"].includes(result.provider) ||
    (result.provider === "commons" &&
      (typeof result.attribution?.author !== "string" ||
        typeof result.attribution.license !== "string"))
  )
    throw Error(t("Réponse d’Aède invalide pour ce logo."));
  return result.provider === "commons"
    ? t(
        "Logo ajouté pour {0} · Wikimedia Commons · {1} · {2}",
        name,
        result.attribution.author,
        result.attribution.license,
      )
    : t("Logo ajouté pour {0}.", name);
}
