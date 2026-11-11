import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { parseAlbumFormats, type AlbumAudioFormat } from "./album-format";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

export type EditionPair<T> = readonly [T, T];
interface ComparisonTrack {
  title: string;
  disc_no: number | null;
  track_no: number | null;
  album_position: number;
  duration_ms: number | null;
}
interface EditionSummary {
  reference: string;
  formats: (AlbumAudioFormat & { channels: number | null })[];
  current: number;
  total: number;
  loudness_lufs: number | null;
  true_peak_dbtp: number | null;
}
export interface EditionComparison {
  editions: EditionPair<EditionSummary>;
  rows: EditionPair<ComparisonTrack | null>[];
}

const maxTracks = 4096;
const pair = (value: unknown): value is [unknown, unknown] =>
  Array.isArray(value) && value.length === 2;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const optionalInteger = (value: unknown, min: number, max: number) =>
  value === null || integer(value, min, max);
const optionalMeasurement = (value: unknown) =>
  value === null || (typeof value === "number" && Number.isFinite(value));
const invalid = () => new Error(t("Comparaison d’éditions Aède invalide."));

/** Consume Aède's complete alignment. The client does not match tracks by title or position. */
export function parseEditionComparison(
  raw: unknown,
  references: EditionPair<string>,
): EditionComparison {
  if (
    !object(raw) ||
    !pair(raw.editions) ||
    !Array.isArray(raw.rows) ||
    raw.rows.length > 2 * maxTracks
  )
    throw invalid();
  function summary(value: unknown, reference: string): EditionSummary {
    if (
      !object(value) ||
      value.reference !== reference ||
      !Array.isArray(value.formats) ||
      !integer(value.total, 0, maxTracks) ||
      !integer(value.current, 0, value.total) ||
      !optionalMeasurement(value.loudness_lufs) ||
      !optionalMeasurement(value.true_peak_dbtp) ||
      (value.loudness_lufs === null && value.true_peak_dbtp !== null)
    )
      throw invalid();
    const formats = parseAlbumFormats(value.formats);
    return {
      reference,
      formats: formats.map((format, i) => {
        const row: unknown = (value.formats as unknown[])[i];
        if (!object(row) || !optionalInteger(row.channels, 1, 0xffff)) throw invalid();
        return { ...format, channels: row.channels as number | null };
      }),
      total: value.total,
      current: value.current,
      loudness_lufs: value.loudness_lufs as number | null,
      true_peak_dbtp: value.true_peak_dbtp as number | null,
    };
  }
  const editions = [
    summary(raw.editions[0], references[0]),
    summary(raw.editions[1], references[1]),
  ] as const;
  const positions = [new Set<number>(), new Set<number>()] as const;
  function track(value: unknown, side: 0 | 1): ComparisonTrack | null {
    if (value === null) return null;
    if (
      !object(value) ||
      typeof value.title !== "string" ||
      !optionalInteger(value.disc_no, 0, 0xffffffff) ||
      !optionalInteger(value.track_no, 0, 0xffffffff) ||
      !optionalInteger(value.duration_ms, 0, Number.MAX_SAFE_INTEGER) ||
      !integer(value.album_position, 1, editions[side].total) ||
      positions[side].has(value.album_position)
    )
      throw invalid();
    positions[side].add(value.album_position);
    return value as unknown as ComparisonTrack;
  }
  const rows = raw.rows.map((row: unknown) => {
    if (!pair(row) || (row[0] === null && row[1] === null)) throw invalid();
    return [track(row[0], 0), track(row[1], 1)] as const;
  });
  if (positions.some((used, side) => used.size !== editions[side]?.total)) throw invalid();
  return { editions, rows };
}

export async function readEditionComparison(
  references: EditionPair<string>,
  owner: AccountSession,
) {
  const [ref, edition] = references;
  const source = referenceSource(ref);
  if (
    ref === edition ||
    !ref.startsWith("release:") ||
    !edition.startsWith("release:") ||
    referenceSource(edition) !== source
  )
    throw invalid();
  return parseEditionComparison(
    await requestAede(
      "/api/v1/presentation/edition-comparison",
      { ref, edition },
      "GET",
      null,
      source,
      owner,
    ),
    references,
  );
}
