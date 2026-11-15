import { cdReference } from "../cd/model";
import { t } from "../i18n";
import { parseRetainedStation } from "../radio/favourites";
import type { Station } from "../radio/directory";
import { referenceSource, type SourceId } from "./sources";
import type { PlayableSelection } from "./playback-selection";

export const MAX_ALARM_QUEUE = 256;
export type AlarmQueueEntry = string | { radio: Station };
const track = (value: unknown, source: SourceId): value is string =>
  typeof value === "string" &&
  value.length <= 2048 &&
  /^track:.+/u.test(value) &&
  !/\p{Cc}/u.test(value) &&
  !cdReference(value) &&
  referenceSource(value) === source;

/** Keep an ordered, bounded list of identities. No audio paths outside catalogue references. */
export function parseAlarmQueue(input: unknown, source: SourceId): AlarmQueueEntry[] {
  const invalid = () => Error(t("Liste de lecture du réveil invalide."));
  if (!Array.isArray(input) || !input.length || input.length > MAX_ALARM_QUEUE) throw invalid();
  return input.map((value: unknown) => {
    if (track(value, source)) return value;
    if (value && typeof value === "object" && !Array.isArray(value) && "radio" in value)
      return { radio: parseRetainedStation(value.radio) };
    throw invalid();
  });
}

/** The alarm belongs to an exact source; refuse a queue we cannot retain in full. */
export function captureAlarmQueue(rows: readonly PlayableSelection[], source: SourceId) {
  if (
    rows.some(
      (row) =>
        referenceSource(row.reference) !== source ||
        (row.radio
          ? row.reference !== radioReference(source, row.radio)
          : !track(row.reference, source)),
    )
  )
    throw Error(t("Le réveil accepte les pistes et radios de la bibliothèque sélectionnée."));
  return parseAlarmQueue(
    rows.map((row) => (row.radio ? { radio: row.radio } : row.reference)),
    source,
  );
}

const radioReference = (source: SourceId, radio: Station) =>
  `radio:@phemios/${source}/${radio.uuid}`;

/** Resolve each exact catalogue placement once, preserving duplicates and radio order. */
export async function resolveAlarmQueue(
  entries: readonly AlarmQueueEntry[],
  source: SourceId,
  read: (reference: string) => Promise<unknown>,
  current: () => boolean,
) {
  const retained = new Map<string, object>();
  const items: object[] = [];
  for (const entry of entries) {
    if (!current()) return;
    if (typeof entry !== "string") {
      items.push({ radio: entry.radio, reference: radioReference(source, entry.radio) });
      continue;
    }
    let row = retained.get(entry);
    if (!row) {
      const value = (await read(entry)) as { items?: { reference?: string }[] } | undefined;
      if (!current()) return;
      const matches = Array.isArray(value?.items)
        ? value.items.filter((item) => item?.reference === entry)
        : [];
      if (matches.length !== 1)
        throw Error(t("Une piste de la liste du réveil n’est plus disponible."));
      row = matches[0]!;
      retained.set(entry, row);
    }
    items.push(row);
  }
  return { items };
}
