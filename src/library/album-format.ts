import { locale, t } from "../i18n";
/** Sourced tuples stay distinct: a mixed edition never pretends every track shares one resolution. */
export interface AlbumAudioFormat {
  container: string;
  codec: string;
  sample_rate: number | null;
  bit_depth: number | null;
}
export function parseAlbumFormats(raw: unknown): AlbumAudioFormat[] {
  if (!Array.isArray(raw) || raw.length > 4096)
    throw new Error(t("Formats audio d’album invalides."));
  const text = (value: unknown) =>
    typeof value === "string" &&
    value.length <= 64 &&
    ![...value].some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    );
  const integer = (value: unknown, maximum: number) =>
    value === null ||
    (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= maximum);
  return raw.map((value) => {
    const row = value as AlbumAudioFormat;
    if (
      !row ||
      !text(row.container) ||
      !text(row.codec) ||
      !integer(row.sample_rate, 0xffffffff) ||
      !integer(row.bit_depth, 0xffff)
    )
      throw new Error(t("Formats audio d’album invalides."));
    return {
      container: row.container,
      codec: row.codec,
      sample_rate: row.sample_rate,
      bit_depth: row.bit_depth,
    };
  });
}
/** Only present known source precision; these clocks are unrelated to the current playback output. */
export function albumFormatLabel(formats: readonly AlbumAudioFormat[] | undefined): string {
  return (formats ?? [])
    .map((row) => {
      const container = row.container.toUpperCase(),
        codec = row.codec.toUpperCase();
      const format = container
        ? container +
          (codec && codec !== container && !["PCM", "DSD", "UNKNOWN"].includes(codec)
            ? ` (${codec})`
            : "")
        : codec || t("Format inconnu");
      const rate =
        row.sample_rate === null
          ? ""
          : `${(row.sample_rate / 1000).toLocaleString(locale(), { maximumFractionDigits: 3 })} kHz`;
      const depth = row.bit_depth === null ? "" : t("{0} bits", row.bit_depth);
      return [format, [rate, depth].filter(Boolean).join(" / ")].filter(Boolean).join(" · ");
    })
    .join(" ; ");
}

/** A missing legacy count never invents a single-disc fact. */
export function albumDiscLabel(count: number | undefined): string {
  return count !== undefined && count > 1 ? t("{0} CD", count) : "";
}
