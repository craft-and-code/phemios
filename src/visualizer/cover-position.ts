import { alphabetLetters } from "../library/alphabet";
import { normalizeName } from "../library/filtering";
export interface Cover {
  reference: string;
  title: string;
}
/** Session memory survives view remounts; explicit reverse starts at its new first album. */
export function createCoverPosition() {
  let reference = "",
    reversed: boolean | undefined;
  return {
    current: (reverse = reversed) => (reverse === reversed ? reference : ""),
    restore(rows: readonly Cover[], reverse: boolean, complete = true): string {
      if (reversed !== reverse) reference = "";
      reversed = reverse;
      if (rows.some((row) => row.reference === reference)) return reference;
      const first = rows[0]?.reference ?? "";
      if (complete || !reference) reference = first;
      return first;
    },
    select(value: string, reverse = reversed) {
      reference = value;
      reversed = reverse;
    },
  };
}
/** Letter landmarks reflect the real order, including reverse and nonalphabetical sorting. */
export function coverLetterStops<Row extends Pick<Cover, "title">>(
  rows: readonly Row[],
  name: (row: Row) => string = (row) => row.title,
) {
  let previous = "";
  return rows.flatMap((row, index) => {
    const initial = normalizeName(name(row)).slice(0, 1).toUpperCase();
    const letter = /^[A-Z]$/.test(initial) ? initial : "#";
    if (letter === previous) return [];
    previous = letter;
    return [{ letter, index }];
  });
}
export type CoverPosition = ReturnType<typeof createCoverPosition>;

/** Give every initial an equal band and distribute its albums inside that band. */
export function coverAlphabetScale(
  initials: readonly string[],
  landmarks: readonly string[] = alphabetLetters,
) {
  const groups = new Map(landmarks.map((letter) => [letter, [] as number[]]));
  initials.forEach((letter, index) => (groups.get(letter) ?? groups.get("#")!).push(index));
  const stride = Math.max(2, ...Array.from(groups.values(), (group) => group.length + 1));
  const coordinates: number[] = [];
  const stops: { index: number; at: number }[] = [];
  landmarks.forEach((letter, band) => {
    const group = groups.get(letter)!;
    group.forEach((index, ordinal) => {
      const at = band * stride + Math.round(((ordinal + 1) * stride) / (group.length + 1));
      coordinates[index] = at;
      stops.push({ index, at });
    });
  });
  return {
    coordinates,
    max: landmarks.length * stride,
    index(value: number) {
      let low = 0;
      let high = stops.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (stops[mid]!.at < value) low = mid + 1;
        else high = mid;
      }
      const before = stops[low - 1];
      const after = stops[low];
      if (!before) return after?.index ?? 0;
      return !after || value - before.at <= after.at - value ? before.index : after.index;
    },
  };
}
