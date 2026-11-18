import { createMemo } from "solid-js";
import { t } from "../i18n";
export interface Lyrics {
  source: string;
  synced: boolean;
  lines: { at_ms: number | null; text: string }[];
}
/** Preserve supplied timestamps and untimed lines without inventing synchronization. */
export function parseLyrics(raw: unknown, reference: string): Lyrics | null {
  const answer = raw as { track: string; lyrics: Lyrics | null };
  if (!answer || answer.track !== reference) throw new Error(t("Paroles Aède invalides."));
  if (answer.lyrics === null) return null;
  const value = answer.lyrics;
  if (
    !value ||
    typeof value.source !== "string" ||
    typeof value.synced !== "boolean" ||
    !Array.isArray(value.lines) ||
    value.lines.length > 10000 ||
    value.lines.some(
      (line) =>
        typeof line.text !== "string" ||
        (line.at_ms !== null && (!Number.isSafeInteger(line.at_ms) || line.at_ms < 0)),
    )
  )
    throw new Error(t("Paroles Aède invalides."));
  return value;
}
/** Group supplied cues once, retaining each timestamp's original line order and blank text. */
export function timedLyricCues(lyrics: Lyrics | null | undefined) {
  if (!lyrics?.synced) return [];
  const groups = new Map<number, string[]>();
  for (const { at_ms, text } of lyrics.lines) {
    if (at_ms === null) continue;
    const group = groups.get(at_ms);
    if (group) group.push(text);
    else groups.set(at_ms, [text]);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([time, lines]) => ({ time, text: lines.join("\n") }));
}

/** Read the rightmost supplied cue at or before the current clock, including after a seek. */
export function activeLyricIndex(cues: readonly { time: number }[], position: number): number {
  let start = 0,
    end = cues.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (cues[middle]!.time <= position) start = middle + 1;
    else end = middle;
  }
  return start - 1;
}

/** Share the current synchronized cue without updating consumers on every playback tick. */
export function createTimedLyricPlayback(
  lyrics: () => Lyrics | null | undefined,
  position: () => number,
) {
  const cues = createMemo(() => timedLyricCues(lyrics()));
  const index = createMemo(() => activeLyricIndex(cues(), position()));
  return { cues, index, cue: createMemo(() => cues()[index()]) };
}
