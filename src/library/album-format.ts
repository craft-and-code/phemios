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
function formatName(row: AlbumAudioFormat): string {
  const container = row.container.toUpperCase(),
    codec = row.codec.toUpperCase();
  return container
    ? container +
        (codec && codec !== container && !["PCM", "DSD", "UNKNOWN"].includes(codec)
          ? ` (${codec})`
          : "")
    : codec || t("Format inconnu");
}
/** Only present known source precision; these clocks are unrelated to the current playback output. */
export function albumFormatLabel(formats: readonly AlbumAudioFormat[] | undefined): string {
  return (formats ?? [])
    .map((row) => {
      const format = formatName(row);
      const rate =
        row.sample_rate === null
          ? ""
          : `${(row.sample_rate / 1000).toLocaleString(locale(), { maximumFractionDigits: 3 })} kHz`;
      const depth =
        row.bit_depth === null
          ? ""
          : t(row.bit_depth === 1 ? "{0} bit" : "{0} bits", row.bit_depth);
      return [format, [rate, depth].filter(Boolean).join(" / ")].filter(Boolean).join(" · ");
    })
    .join(" ; ");
}

/** Keep known release and source audio data on the same line. */
export function audioMetadataLine(
  year: unknown,
  formats: readonly AlbumAudioFormat[] | undefined,
): string {
  const date = typeof year === "number" && Number.isInteger(year) && year > 0 ? year : "";
  return [date, albumFormatLabel(formats)].filter(Boolean).join(" · ");
}

/** A missing legacy count never invents a single-disc fact. */
export function albumDiscLabel(count: number | undefined): string {
  return count !== undefined && count > 1 ? t("{0} CD", count) : "";
}

/** Header characteristics only; FlacCompagnon's content-analysis verdict remains separate. */
export function albumFormatBadges(formats: readonly AlbumAudioFormat[] | undefined) {
  const lossy = new Set(["aac", "ac3", "eac3", "mp1", "mp2", "mp3", "opus", "vorbis", "wma"]);
  const pcm = new Set(["flac", "alac", "pcm", "wav", "aiff", "aif", "ape", "wavpack", "wv"]);
  const badges = new Map<
    string,
    {
      label: string;
      kind: "format" | "quality";
      tone: "quality" | "clean" | "muted";
      details: Set<string>;
    }
  >();
  const add = (
    label: string,
    kind: "format" | "quality",
    tone: "quality" | "clean" | "muted",
    detail: string,
  ) => {
    const key = `${kind}:${label}`;
    const previous = badges.get(key);
    if (previous) previous.details.add(detail);
    else badges.set(key, { label, kind, tone, details: new Set([detail]) });
  };
  for (const row of formats ?? []) {
    const codec = row.codec.toLowerCase(),
      container = row.container.toLowerCase();
    const format = formatName(row);
    let quality: string | undefined,
      tone: "quality" | "clean" | "muted" = "muted";
    if (["dsd", "dst"].includes(codec) || ["dsf", "dff", "dsdiff", "sacd"].includes(container)) {
      const multiple = [64, 128, 256, 512, 1024].find(
        (n) => row.sample_rate === 44100 * n || row.sample_rate === 48000 * n,
      );
      quality = multiple ? `DSD${multiple}` : "DSD";
      tone = "quality";
    } else if (lossy.has(codec)) quality = t("Avec perte");
    else if (
      pcm.has(codec) ||
      codec.startsWith("pcm_") ||
      ((!codec || codec === "unknown") && pcm.has(container))
    ) {
      if (row.sample_rate === 44100 && row.bit_depth === 16) {
        quality = t("Qualité CD");
        tone = "clean";
      } else if (
        row.sample_rate !== null &&
        row.bit_depth !== null &&
        (row.sample_rate > 48000 || row.bit_depth > 16)
      ) {
        quality = "Hi-Res";
        tone = "quality";
      } else if (row.sample_rate !== null && row.bit_depth !== null) quality = "PCM";
    }
    const detail = albumFormatLabel([row]);
    add(format, "format", "muted", detail);
    if (quality) add(quality, "quality", tone, detail);
  }
  return [...badges.values()]
    .sort((a, b) => Number(a.kind === "quality") - Number(b.kind === "quality"))
    .map(({ details, ...badge }) => ({ ...badge, detail: [...details].join(" ; ") }));
}
