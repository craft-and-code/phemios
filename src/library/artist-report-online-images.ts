import { artistReportPhotos } from "../platform/desktop";
import { biographyTarget } from "./biography-reading";
import type { ArtistReport } from "./artist-report";
import type { AccountSession } from "./server";
import { artistReportImageNotice, type ArtistReportImage } from "./artist-report-editions";
import { t } from "../i18n";
/** Public photo bytes remain ephemeral; every retained credit travels into the exported PDF. */
export async function readArtistReportOnlineImages(
  report: ArtistReport,
  owner: AccountSession,
  current: () => boolean,
): Promise<ArtistReportImage[]> {
  try {
    const target = biographyTarget(report.artist.biographyCredit?.url);
    const value = await artistReportPhotos(report.artist.reference, owner, target);
    if (!current()) throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
    const result = value as { photos?: unknown; warnings?: unknown };
    if (!Array.isArray(result?.photos) || result.photos.length > 6)
      throw Error(t("Réponse du service de photos invalide."));
    const credits: { source: string; credit: string; licence: string }[] = [];
    const images = result.photos.map((raw) => {
      const row = raw as Record<string, unknown>;
      if (
        !row ||
        !["portrait", "background"].includes(String(row.kind)) ||
        typeof row.base64 !== "string" ||
        row.base64.length > 2.8 * 1024 * 1024 ||
        [row.source, row.credit, row.licence].some(
          (value) => typeof value !== "string" || value.length > 4096,
        )
      )
        throw Error(t("Réponse du service de photos invalide."));
      const source = new URL(row.source as string);
      if (
        source.protocol !== "https:" ||
        !["fanart.tv", "commons.wikimedia.org"].includes(source.hostname)
      )
        throw Error(t("Réponse du service de photos invalide."));
      const decoded = atob(row.base64),
        bytes = Uint8Array.from(decoded, (c) => c.charCodeAt(0));
      credits.push({
        source: source.href,
        credit: row.credit as string,
        licence: row.licence as string,
      });
      return {
        reference: report.artist.reference,
        kind: row.kind as "portrait" | "background",
        bytes,
        source: source.href,
      };
    });
    report.imageCredits = [...(report.imageCredits ?? []), ...credits];
    artistReportImageNotice(
      report,
      t("Photos distinctes récupérées en ligne : {count}.").replace(
        "{count}",
        String(images.length),
      ),
    );
    if (
      Array.isArray(result.warnings) &&
      result.warnings.every((value) => typeof value === "string" && value.length <= 1024)
    ) {
      for (const warning of result.warnings) artistReportImageNotice(report, t(warning));
    }
    if (!images.length)
      artistReportImageNotice(
        report,
        t(
          "Aucune photo en ligne de qualité suffisante n’a été trouvée. Les visuels disponibles dans la bibliothèque sont utilisés.",
        ),
      );
    return images;
  } catch (error) {
    if (!current() || (error instanceof Error && error.name === "ArtistReportImagesUnsupported"))
      throw error;
    artistReportImageNotice(
      report,
      error instanceof Error ? error.message : t("Recherche de photos en ligne indisponible."),
    );
    return [];
  }
}
