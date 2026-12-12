import type { useLibrary } from "../library/context";
import { readAlbumVideos } from "../library/album-video";
import type { TagRow } from "./model";

import { tagPlaybackAction } from "./playback";

export function tagEditorPlayback(library: ReturnType<typeof useLibrary>) {
  const editor = library.tagEditor;
  const action = (row: TagRow) =>
    tagPlaybackAction(
      playbackReference(row),
      library.player.state().reference,
      library.player.visualState().status,
    );
  const playbackReference = (row: TagRow) =>
    row.playback
      ? (library.player
          .queue()
          .find(
            (queued) =>
              queued.video?.item.selection_key === row.playback?.video?.item.selection_key &&
              queued.album?.reference === row.playback?.album?.reference,
          )?.reference ?? row.playback.reference)
      : row.reference;
  async function play(row: TagRow, admitted: () => boolean = () => true) {
    if (!admitted()) throw Error("Phémios account changed");
    const reference = playbackReference(row);
    if (library.player.busy() || !library.player.canStart(reference))
      throw Error("This file is unavailable for playback");
    const current = action(row);
    if (current !== "play") return library.player.action(current);
    if (!row.playback) return library.player.startReference(row.reference);
    const held = row.playback,
      owner = library.session();
    if (!held?.video || !held.album || !owner) throw Error("Video source is unavailable");
    const list = await readAlbumVideos(held.album.reference, owner);
    const item = list?.items.find(
      (video) =>
        (video.selection_key ?? video.id) ===
        (held.video!.item.selection_key ?? held.video!.item.id),
    );
    if (
      !list ||
      !item ||
      !admitted() ||
      library.session() !== owner ||
      !editor.rows().some((current) => current.reference === row.reference)
    )
      throw Error("This video is no longer available");
    return library.player.startMixedSelection(
      [
        {
          ...held,
          title: row.snapshot.fields.title?.[0] ?? held.title,
          artist: row.snapshot.fields.artist?.[0] ?? held.artist,
          reference: `video:@phemios/${library.source()}/${item.id}`,
          video: { item, stream: list.stream, compact: list.compact },
        },
      ],
      0,
    );
  }
  return { action, reference: playbackReference, play };
}
