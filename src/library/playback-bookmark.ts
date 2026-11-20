import { isAlbumVideo } from "./album-video-model";
import { parseRetainedStation } from "../radio/favourites";
import { t } from "../i18n";
import type { PlayableSelection } from "./playback-selection";
import type { PlaybackState } from "./playback-state";
import { referenceSource } from "./sources";
export interface PlaybackBookmark {
  version: 1;
  owner: string;
  savedAt: number;
  rows: PlayableSelection[];
  order: number[];
  index: number;
  positionMs: number;
  durationMs: number | null;
  shuffled: boolean;
  repeat: "off" | "one" | "all";
}
const limit = 8 * 1024 * 1024;
const key = (owner: string) => `phemios.playback-bookmark.v1:${encodeURIComponent(owner)}`;
const text = (value: unknown, maximum = 4096): value is string =>
  typeof value === "string" && value.length <= maximum;
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;
const invalid = () => Error(t("File de lecture enregistrée invalide."));
/** Validate local private state as strictly as IPC; persisted data never grants playback rights. */
export function parsePlaybackBookmark(raw: string, owner: string): PlaybackBookmark {
  if (raw.length > limit) throw invalid();
  const value = JSON.parse(raw) as PlaybackBookmark;
  if (
    !value ||
    value.version !== 1 ||
    value.owner !== owner ||
    !count(value.savedAt) ||
    !Array.isArray(value.rows) ||
    !value.rows.length ||
    value.rows.length > 4096 ||
    !Array.isArray(value.order) ||
    value.order.length !== value.rows.length ||
    new Set(value.order).size !== value.order.length ||
    value.order.some((n) => !count(n) || n >= value.rows.length) ||
    !count(value.index) ||
    value.index >= value.rows.length ||
    !count(value.positionMs) ||
    value.positionMs > 31_536_000_000 ||
    !(value.durationMs === null || count(value.durationMs)) ||
    typeof value.shuffled !== "boolean" ||
    !["off", "one", "all"].includes(value.repeat)
  )
    throw invalid();
  const source = referenceSource(value.rows[0]?.reference ?? "");
  for (const row of value.rows) {
    if (
      !row ||
      !text(row.reference, 16384) ||
      !(row.radio
        ? row.reference === `radio:@phemios/${source}/${parseRetainedStation(row.radio).uuid}`
        : row.video
          ? row.reference === `video:@phemios/${source}/${row.video.item?.id}`
          : row.reference.startsWith("track:")) ||
      referenceSource(row.reference) !== source ||
      !text(row.title) ||
      !text(row.artist) ||
      !count(row.number) ||
      row.number < 1 ||
      !count(row.albumTotal) ||
      row.albumTotal < row.number ||
      (row.durationMs != null && !count(row.durationMs))
    )
      throw invalid();
    if (row.radio && row.album !== null) throw invalid();
    if (
      row.video &&
      (!row.album ||
        row.radio ||
        !isAlbumVideo(row.video.item) ||
        typeof row.video.stream !== "boolean" ||
        typeof row.video.compact !== "boolean" ||
        (row.video.albumNumbered !== undefined && row.video.albumNumbered !== true))
    )
      throw invalid();
    const album = row.album;
    if (
      album !== null &&
      (!album ||
        !text(album.reference, 16384) ||
        !album.reference.startsWith("release:") ||
        referenceSource(album.reference) !== source ||
        !text(album.title) ||
        !(album.artist === null || text(album.artist, 16384)) ||
        !(album.year === null || count(album.year)) ||
        typeof album.compilation !== "boolean" ||
        !Array.isArray(album.tags) ||
        album.tags.length !== 0 ||
        (album.cover !== undefined && typeof album.cover !== "boolean"))
    )
      throw invalid();
  }
  // Older bookmarks numbered bonus clips separately. Recover the audio count from
  // the exact edition, even if individual songs were removed or the queue reordered.
  const legacy = new Map<string, { audio: number; clips: number }>();
  for (const row of value.rows)
    if (row.video && !row.video.albumNumbered && row.album) {
      legacy.set(row.album.reference, { audio: 0, clips: row.albumTotal });
    }
  if (legacy.size) {
    for (const row of value.rows) {
      const group = row.album && legacy.get(row.album.reference);
      if (group && !row.video) group.audio = Math.max(group.audio, row.albumTotal);
    }
    for (const row of value.rows) {
      const group = row.album && legacy.get(row.album.reference);
      if (!group?.audio) continue;
      if (!count(group.audio + group.clips)) throw invalid();
      if (row.video && !row.video.albumNumbered) {
        row.number += group.audio;
        row.video.albumNumbered = true;
      }
      row.albumTotal = group.audio + group.clips;
    }
  }
  return value;
}
/** Compact removed slots while retaining duplicate occurrences and the original shuffle baseline. */
export function capturePlaybackBookmark(
  owner: string,
  rows: readonly PlayableSelection[],
  order: readonly number[],
  state: PlaybackState,
): PlaybackBookmark | undefined {
  if (!order.length || state.source === "cd" || state.device === "@hqplayer") return undefined;
  const ids = [...order].sort((a, b) => a - b);
  const map = new Map(ids.map((id, index) => [id, index]));
  const current = order.includes(state.index) && rows[state.index]?.reference === state.reference;
  const snapshot: PlaybackBookmark = {
    version: 1,
    owner,
    savedAt: Date.now(),
    rows: ids.map((id) => {
      const row = rows[id];
      if (!row) throw invalid();
      const album = row.album;
      return {
        ...(row.radio ? { radio: row.radio } : {}),
        ...(row.video
          ? {
              video: {
                item: {
                  id: row.video.item.id,
                  name: row.video.item.name,
                  bytes: row.video.item.bytes,
                  duration_ms: row.video.item.duration_ms,
                  ...(row.video.item.selection_key
                    ? { selection_key: row.video.item.selection_key }
                    : {}),
                  ...(row.video.item.mime ? { mime: row.video.item.mime } : {}),
                },
                ...(row.video.albumNumbered ? { albumNumbered: true as const } : {}),
                compact: row.video.compact,
                stream: row.video.stream,
              },
            }
          : {}),
        reference: row.reference,
        title: row.title,
        artist: row.artist,
        number: row.number,
        albumTotal: row.albumTotal,
        ...(row.durationMs === undefined ? {} : { durationMs: row.durationMs }),
        album: album
          ? {
              reference: album.reference,
              title: album.title,
              artist: album.artist,
              year: album.year,
              compilation: album.compilation,
              tags: [],
              ...(album.cover === undefined ? {} : { cover: album.cover }),
            }
          : null,
      };
    }),
    order: order.map((id) => map.get(id)!),
    index: map.get(current ? state.index : order[0]!)!,
    positionMs: current && state.status !== "ended" ? state.position_ms : 0,
    durationMs: current ? state.duration_ms : null,
    shuffled: state.shuffled,
    repeat: state.repeat,
  };
  return parsePlaybackBookmark(JSON.stringify(snapshot), owner);
}
/** Corrupt/unreadable bytes remain intact and block replacement until an explicit clear. */
export function playbackBookmarkStore(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  owner: string,
) {
  let blocked = false;
  let saved: PlaybackBookmark | undefined;
  let base = 0;
  return {
    read() {
      try {
        const raw = storage.getItem(key(owner));
        if (raw === null) return undefined;
        saved = parsePlaybackBookmark(raw, owner);
        base = saved.savedAt;
        const clock = storage.getItem(key(owner) + ":clock");
        if (clock !== null) {
          if (clock.length > 4096) throw invalid();
          const tick = JSON.parse(clock);
          if (!tick || tick.owner !== owner || tick.version !== 1 || !count(tick.base))
            throw invalid();
          if (tick.base === base)
            saved = parsePlaybackBookmark(
              JSON.stringify({
                ...saved,
                index: tick.index,
                positionMs: tick.positionMs,
                durationMs: tick.durationMs,
                savedAt: tick.savedAt,
              }),
              owner,
            );
        }
        return saved;
      } catch (error) {
        blocked = true;
        throw error;
      }
    },
    write(value: PlaybackBookmark) {
      if (blocked) throw invalid();
      value = { ...value, savedAt: Math.max(value.savedAt, base + 1) };
      const raw = JSON.stringify(value);
      parsePlaybackBookmark(raw, owner);
      storage.setItem(key(owner), raw);
      base = value.savedAt;
      saved = value;
      return value;
    },
    writePosition(index: number, positionMs: number, durationMs: number | null) {
      if (
        blocked ||
        !saved ||
        !count(index) ||
        index >= saved.rows.length ||
        !count(positionMs) ||
        positionMs > 31_536_000_000 ||
        !(durationMs === null || count(durationMs))
      )
        throw invalid();
      if (
        saved.index === index &&
        saved.positionMs === positionMs &&
        saved.durationMs === durationMs
      )
        return saved;
      const savedAt = Date.now();
      storage.setItem(
        key(owner) + ":clock",
        JSON.stringify({ version: 1, owner, base, index, positionMs, durationMs, savedAt }),
      );
      saved = { ...saved, index, positionMs, durationMs, savedAt };
      return saved;
    },
    refuse() {
      blocked = true;
    },
    clear() {
      storage.removeItem(key(owner));
      storage.removeItem(key(owner) + ":clock");
      saved = undefined;
      base = 0;
      blocked = false;
    },
  };
}
