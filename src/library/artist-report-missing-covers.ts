import { missingCoverAede } from "../platform/desktop";
import type { ArtistReport } from "./artist-report";
import type { AccountSession } from "./server";
import { missingAlbum } from "./missing-album";
import {
  appendArtistReportImage,
  artistReportImageLimit,
  artistReportImageNotice,
  type ArtistReportImage,
} from "./artist-report-editions";
import { t } from "../i18n";
/** Reuse Aède's exact release-group acquisition/cache policy; no guessed title or music-folder writes. */
export async function appendArtistReportMissingCovers(
  report: ArtistReport,
  owner: AccountSession,
  current: () => boolean,
  online: boolean,
  images: ArtistReportImage[],
  read = missingCoverAede,
) {
  const started = Date.now();
  let found = 0;
  const check = () => {
    if (!current()) throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
  };
  for (const row of report.missing) {
    check();
    if (images.length >= artistReportImageLimit || Date.now() - started > 60000) break;
    try {
      // Auditors and an unchecked Internet option use cached pictures only.
      const bytes = new Uint8Array(
        await read(
          row.artist,
          row.release_group,
          online && owner.account.role !== "auditor",
          owner.nativeSession,
        ),
      );
      check();
      if (!bytes.length) continue;
      if (bytes.length > 6 * 1024 * 1024) continue;
      const source = `https://coverartarchive.org/release-group/${row.release_group}`;
      if (
        !appendArtistReportImage(images, {
          reference: missingAlbum(row).reference,
          kind: "cover",
          bytes,
          source,
        })
      )
        break;
      report.imageCredits = [
        ...(report.imageCredits ?? []),
        {
          source,
          credit: `Cover Art Archive / MusicBrainz · ${row.title}`,
          licence: t("Ayants droit d’origine"),
        },
      ];
      found++;
    } catch (error) {
      check();
      if (error instanceof Error && error.name === "ArtistReportImagesUnsupported") throw error;
      artistReportImageNotice(
        report,
        error instanceof Error ? error.message : t("Récupération des pochettes indisponible."),
      );
      // A shared archive outage must not trigger one long failed request per missing album.
      break;
    }
  }
  if (report.missing.length)
    artistReportImageNotice(
      report,
      t("Pochettes des albums manquants intégrées : {found} sur {total}.")
        .replace("{found}", String(found))
        .replace("{total}", String(report.missing.length)),
    );
}
