import { t } from "../i18n";
import { record } from "./track-page";
import { validateCreditDetails, type CreditDetails } from "./track-detail";

export interface AlbumEdition extends CreditDetails {
  date: string | null;
  first_release: { date: string; source: string } | null;
  media: string | null;
  catalog_number: string | null;
  barcode: string | null;
  release_mbid: string | null;
  release_group_mbid: string | null;
}

/** The edition is optional on older engines; invalid facts cannot migrate to another album. */
export function parseAlbumEdition(value: unknown, reference: string): AlbumEdition | undefined {
  const row = record(value);
  if (row.reference !== reference) throw new Error(t("Édition Aède invalide."));
  if (row.edition === undefined) return undefined;
  const edition = record(row.edition);
  if (
    ![
      edition.date,
      edition.media,
      edition.catalog_number,
      edition.barcode,
      edition.release_mbid,
      edition.release_group_mbid,
    ].every((field) => field === null || typeof field === "string")
  )
    throw new Error(t("Édition Aède invalide."));
  if (edition.first_release !== null) {
    const first = record(edition.first_release);
    if (typeof first.date !== "string" || typeof first.source !== "string")
      throw new Error(t("Édition Aède invalide."));
  }
  validateCreditDetails(edition, reference);
  return edition as unknown as AlbumEdition;
}
