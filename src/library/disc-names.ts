import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { libraryToolsRoot, requireLibraryTools } from "./library-tools";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

const path = `${libraryToolsRoot}/disc-names`;
/** Aède's own bound, in UTF-8 bytes. */
const maximum = 512;

export interface DiscTrackName {
  reference: string;
  disc: number | null;
  number: number | null;
  /** The disc's own reading; empty while an entered name hides it from Aède's answer. */
  shown: string;
  title: string;
}
/** An empty text means that nothing was entered and the disc's own reading applies. */
export interface DiscNames {
  reference: string;
  shown: string;
  album: string;
  artist: string;
  year: string;
  tracks: DiscTrackName[];
}

const invalid = () => new Error(t("Réponse d’administration Aède invalide."));
const position = (value: unknown) =>
  value === null || (Number.isSafeInteger(value) && Number(value) >= 0)
    ? (value as number | null)
    : undefined;

export function parseDiscNames(raw: unknown, expected: string): DiscNames {
  const row = (raw ?? {}) as Record<string, unknown>;
  const entered = (value: unknown) => {
    if (value === null) return "";
    if (typeof value !== "string") throw invalid();
    return value;
  };
  if (
    row.reference !== expected ||
    typeof row.shown !== "string" ||
    !Array.isArray(row.items) ||
    !row.items.length
  )
    throw invalid();
  const tracks = row.items.map((value: unknown): DiscTrackName => {
    const item = (value ?? {}) as Record<string, unknown>;
    const disc = position(item.disc),
      number = position(item.number);
    if (
      typeof item.reference !== "string" ||
      !item.reference.startsWith("track:") ||
      typeof item.shown !== "string" ||
      disc === undefined ||
      number === undefined
    )
      throw invalid();
    const title = entered(item.title);
    return { reference: item.reference, disc, number, shown: title ? "" : item.shown, title };
  });
  if (new Set(tracks.map((track) => track.reference)).size !== tracks.length) throw invalid();
  const album = entered(row.album);
  return {
    reference: expected,
    shown: album ? "" : row.shown,
    album,
    artist: entered(row.artist),
    year: entered(row.year ?? null),
    tracks,
  };
}

export async function readDiscNames(
  reference: string,
  owner: AccountSession,
  current: () => boolean = () => true,
): Promise<DiscNames> {
  const source = referenceSource(reference);
  await requireLibraryTools(source, owner, "disc_names_v1");
  if (!current()) throw invalid();
  return parseDiscNames(
    await requestAede(path, { ref: reference }, "GET", null, source, owner),
    reference,
  );
}

/** Whether Aède would refuse one of the names, so the form can say so before sending. */
export const discNameTooLong = (names: DiscNames) =>
  [names.album, names.artist, ...names.tracks.map((track) => track.title)].some(
    (name) => new TextEncoder().encode(name.trim()).length > maximum,
  );

/** Aède accepts four digits, or nothing to keep the disc's own year. */
export const discYearInvalid = (names: DiscNames) => !/^(?:[12]\d{3})?$/.test(names.year.trim());

/** The whole form is sent: Aède refuses it when the disc's tracks have changed meanwhile. */
export async function saveDiscNames(names: DiscNames, owner: AccountSession): Promise<boolean> {
  const result = await requestAede<{ saved?: unknown; scan_required?: unknown }>(
    path,
    {},
    "POST",
    {
      reference: names.reference,
      album: names.album,
      artist: names.artist,
      year: names.year,
      titles: names.tracks.map(({ reference, title }) => ({ reference, title })),
    },
    referenceSource(names.reference),
    owner,
  );
  if (typeof result?.saved !== "boolean" || result.scan_required !== result.saved) throw invalid();
  return result.saved;
}
