import { t } from "../i18n";

export type LogoOrigin =
  | { provider: "manual" }
  | { provider: "fanart"; source?: string }
  | { provider: "discogs"; source: string }
  | { provider: "commons"; attribution: { author: string; license: string; source?: string } };

export function logoResultMessage(result: LogoOrigin | null, name: string) {
  if (result === null) return t("Aucun logo trouvé pour {0}.", name);
  if (
    !result ||
    !["manual", "fanart", "commons", "discogs"].includes(result.provider) ||
    (result.provider === "discogs" &&
      !/^https:\/\/www\.discogs\.com\/label\/[1-9]\d*$/.test(result.source)) ||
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

/** A page fallback is not a completed image download; expose the actionable provider state. */
export function discogsLogoMessage(status: string | undefined, imageSupported: boolean) {
  if (!imageSupported)
    return t("Mettez à jour puis redémarrez Aède pour récupérer les logos Discogs.");
  if (status === "token_required")
    return t(
      "Renseignez le jeton Discogs dans Préférences → Sources externes, puis relancez la recherche.",
    );
  if (status === "authentication_required")
    return t(
      "Accès Discogs refusé. Remplacez la clé enregistrée dans Préférences → Sources externes par un jeton personnel créé avec « Generate new token » (pas une Consumer Key), puis relancez la recherche.",
    );
  if (status === "unavailable")
    return t("Discogs n’a pas pu fournir le logo. Vérifiez le jeton ou réessayez.");
  return t("La page du label a été trouvée, mais Discogs n’a fourni aucune image.");
}
