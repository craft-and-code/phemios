export const MOOD_PAGE_SIZE = 50;

export type MoodLocation = { id: string; offset: number } | { showEmpty: true };

export function moodHref(id: string, offset = 0): string {
  const params = new URLSearchParams({ mood: id });
  if (offset) params.set("offset", String(offset));
  return `#/moods?${params}`;
}

export function parseMoodLocation(query: string): MoodLocation | undefined {
  const params = new URLSearchParams(query);
  if (params.size === 1 && params.get("empty") === "1") return { showEmpty: true };
  const id = params.get("mood");
  const rawOffset = params.get("offset");
  if (
    !id ||
    new TextEncoder().encode(id).length > 128 ||
    params.size !== (rawOffset === null ? 1 : 2)
  )
    return;
  if (rawOffset !== null && !/^(?:0|[1-9]\d*)$/.test(rawOffset)) return;
  const offset = Number(rawOffset ?? "0");
  if (Number.isSafeInteger(offset) && offset % MOOD_PAGE_SIZE === 0) return { id, offset };
}
