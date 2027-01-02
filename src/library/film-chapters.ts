import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { libraryToolsRoot, requireLibraryTools } from "./library-tools";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

const path = `${libraryToolsRoot}/film-chapters`;

export interface Film {
  /** One of the film's present tracks. */
  reference: string;
  name: string;
  /** Zero when the chapters cannot be read, for example without the drive. */
  chapters: number;
  /** Chapters with a name of their own. */
  named: number;
  /** The saved choice. */
  split: boolean;
  /** What the catalogue shows now; it follows the choice at the next scan. */
  listed: boolean;
  /** Whether present tracks have a rating, a note or a place in a playlist. */
  personal: boolean;
}

const invalid = () => new Error(t("Réponse d’administration Aède invalide."));
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

export function parseFilms(raw: unknown, expected: string): Film[] {
  const answer = (raw ?? {}) as Record<string, unknown>;
  if (answer.reference !== expected || !Array.isArray(answer.items)) throw invalid();
  return answer.items.map((value: unknown): Film => {
    const { reference, name, chapters, named, split, listed, personal } = (value ?? {}) as Record<
      string,
      unknown
    >;
    if (
      typeof reference !== "string" ||
      !reference.startsWith("track:") ||
      typeof name !== "string" ||
      !count(chapters) ||
      !count(named) ||
      named > chapters ||
      typeof split !== "boolean" ||
      typeof listed !== "boolean" ||
      typeof personal !== "boolean"
    )
      throw invalid();
    return { reference, name, chapters, named, split, listed, personal };
  });
}

/** Films among the files of a track or album that have chapters, or a choice to take back. */
export async function readFilms(
  reference: string,
  owner: AccountSession,
  current: () => boolean = () => true,
): Promise<Film[]> {
  const source = referenceSource(reference);
  await requireLibraryTools(source, owner, "film_chapters_v1");
  if (!current()) throw invalid();
  return parseFilms(
    await requestAede(path, { ref: reference }, "GET", null, source, owner),
    reference,
  );
}

/** Returns whether the choice changed, and therefore needs a scan. */
export async function splitFilm(
  film: Pick<Film, "reference">,
  split: boolean,
  owner: AccountSession,
): Promise<boolean> {
  const result = await requestAede<{ saved?: unknown; scan_required?: unknown }>(
    path,
    {},
    "POST",
    { reference: film.reference, split },
    referenceSource(film.reference),
    owner,
  );
  if (typeof result?.saved !== "boolean" || result.scan_required !== result.saved) throw invalid();
  return result.saved;
}
