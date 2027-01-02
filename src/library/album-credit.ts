import { t } from "../i18n";

/** A missing album artist means several artists only when the edition is a compilation. */
export function missingAlbumArtist(album: { compilation?: boolean | undefined } | undefined) {
  return album?.compilation === true ? t("Artistes divers") : t("Artiste inconnu");
}

/** A Blu-ray numbers the programmes of one disc, which are not separate CDs. */
export function discLabel(disc: number | null, programmes: boolean) {
  if (disc === null) return t("Disque non renseigné");
  return programmes ? t("Programme {0}", disc) : t("CD {0}", disc);
}

export const hasProgrammes = (formats: readonly { container: string }[] | undefined) =>
  !!formats?.length && formats.every((format) => format.container.toLowerCase() === "bluray");

/** Matroska and MP4 films with AC-3 sound are the only ones Aède can list by chapter. */
export const isFilm = (
  formats: readonly { container: string; codec: string }[] | undefined,
): boolean =>
  !!formats?.some(
    (format) =>
      ["matroska", "mp4"].includes(format.container.toLowerCase()) &&
      ["ac3", "eac3"].includes(format.codec.toLowerCase()),
  );

/** SACD images and Blu-ray folders cannot be tagged, so their names are entered in Aède instead. */
export const isDisc = (formats: readonly { container: string }[] | undefined) =>
  !!formats?.some((format) => ["bluray", "sacd"].includes(format.container.toLowerCase()));
