import { t } from "../i18n";
import { readLibrarySelection } from "../library/selection-read";
import { queueAdditionSelection, type PlayableSelection } from "../library/playback-selection";
import { readAlbumVideos, type AlbumVideoList } from "../library/album-video";
import { albumVideoTitle } from "../library/album-video-model";
import { engineReference, referenceSource } from "../library/sources";
import type { QueueSearchItem } from "../library/queue-search";
import type { AccountSession } from "../library/server";
import type { Album, Artist } from "../library/types";
/** File maintenance always discovers the original programme, then applies exclusions only when requested. */
export async function readTagSelection(
  row: QueueSearchItem,
  owner: AccountSession,
  albums: readonly Album[],
  artists: readonly Artist[],
  scannedAt: number | undefined,
  current: () => boolean,
  includeExcluded: boolean,
  readVideos: (
    reference: string,
    owner: AccountSession,
  ) => Promise<AlbumVideoList | undefined> = readAlbumVideos,
) {
  const raw = await readLibrarySelection(row, owner, albums, scannedAt, current, true, false);
  if (!current() || raw === undefined) return;
  const original =
    Array.isArray((raw as { items?: unknown }).items) &&
    (raw as { items: unknown[] }).items.length === 0
      ? []
      : queueAdditionSelection(raw, albums, artists, row.reference);
  let selected = original;
  if (!includeExcluded && original.length) {
    const allowed = await readLibrarySelection(
      row,
      owner,
      albums,
      scannedAt,
      current,
      false,
      false,
    );
    if (!current() || allowed === undefined) return;
    const items = (allowed as { items: unknown[] }).items;
    const accepted = new Set(
      Array.isArray(items) && items.length
        ? queueAdditionSelection(allowed, albums, artists, row.reference).map(
            (row) => row.reference,
          )
        : [],
    );
    selected = original.filter((row) => accepted.has(row.reference));
  }
  const result: PlayableSelection[] = [...selected];
  if (!row.reference || !/^(release|artist|label):/.test(row.reference)) return result;
  const releases = new Map(
    original.flatMap((row) => (row.album ? [[row.album.reference, row.album] as const] : [])),
  );
  if (result.length > 256) throw Error(t("La sélection est limitée à 256 fichiers."));
  const ordered = [...releases.values()];
  // Bound provider/IPC pressure while retaining deterministic album and video order.
  for (let at = 0; at < ordered.length; at += 4) {
    if (!current()) return;
    const group = ordered.slice(at, at + 4);
    const lists = await Promise.all(group.map((album) => readVideos(album.reference, owner)));
    if (!current()) return;
    for (const [index, album] of group.entries()) {
      const list = lists[index];
      for (const item of list?.items ?? []) {
        const key = item.selection_key ?? item.id;
        if (!includeExcluded && list?.excluded?.includes(key)) continue;
        const source = referenceSource(album.reference);
        result.push({
          reference: `video:@phemios/${source}/${engineReference(album.reference, source)}#${key}`,
          title: albumVideoTitle(item),
          album,
          artist: original.find((row) => row.album?.reference === album.reference)?.artist ?? "",
          number: 1,
          albumTotal: 1,
          video: { item, stream: list!.stream, compact: list!.compact },
        });
      }
      if (result.length > 256) throw Error(t("La sélection est limitée à 256 fichiers."));
    }
  }
  return result;
}
