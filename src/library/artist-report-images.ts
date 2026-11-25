import type { ArtistReport } from "./artist-report";
import type { AccountSession } from "./server";
import {
  artistReportImageLimit,
  artistReportImageBytes,
  artistReportImageNotice,
  type ArtistReportImage,
} from "./artist-report-editions";
import { artworkAede } from "../platform/desktop";
import { t } from "../i18n";
/** Only advertised, same-artist library artwork is read; export never starts external enrichment. */
export async function readArtistReportImages(
  report: ArtistReport,
  owner: AccountSession,
  current: () => boolean,
  read = artworkAede,
): Promise<ArtistReportImage[]> {
  const jobs: { reference: string; kind: ArtistReportImage["kind"] }[] = [];
  for (const kind of ["background", "portrait", "banner"] as const)
    if (report.artist.media?.[kind]) jobs.push({ reference: report.artist.reference, kind });
  if (!report.artist.media && report.artist.artwork)
    jobs.push({ reference: report.artist.reference, kind: "portrait" });
  for (const album of report.albums.filter((album) => album.cover))
    jobs.push({ reference: album.reference, kind: "cover" });
  const images: ArtistReportImage[] = [];
  let total = 0,
    unavailable = Math.max(0, jobs.length - artistReportImageLimit);
  for (const job of jobs.slice(0, artistReportImageLimit)) {
    if (!current()) throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
    try {
      const bytes = new Uint8Array(await read(job.reference, job.kind, owner.nativeSession));
      if (!current()) throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
      if (
        !bytes.length ||
        bytes.length > 6 * 1024 * 1024 ||
        total + bytes.length > artistReportImageBytes ||
        images.length >= artistReportImageLimit
      ) {
        unavailable++;
        continue;
      }
      total += bytes.length;
      images.push({ ...job, bytes });
    } catch (error) {
      if (!current()) throw error;
      unavailable++;
    }
  }
  if (unavailable)
    artistReportImageNotice(
      report,
      t("Certains visuels de la bibliothèque n’ont pas pu être intégrés au document."),
    );
  return images;
}
