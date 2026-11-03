import { createMemo } from "solid-js";
import { Artwork } from "../components/Artwork";
import { artistPresentationImage } from "../library/artist-presentation";
import { referenceSource } from "../library/sources";
import type { useLibrary } from "../library/context";
import type { HomeMediaItem } from "../components/home-dashboard/types";
/** Home reuses resident artwork and the existing reference player; statistics do not invent external media URLs. */
export function createHomeMedia(
  library: ReturnType<typeof useLibrary>,
  current: () => boolean,
  onGenre: ((genre: string) => void) | undefined,
) {
  const albumIndex = createMemo(
    () => new Map(library.albums().map((album) => [album.reference, album])),
  );
  const trackIndex = createMemo(
    () =>
      new Map(
        library.publicSnapshot(library.source())?.tracks?.map((track) => [track.reference, track]),
      ),
  );
  function artwork(item: HomeMediaItem) {
    const album = albumIndex().get(
      item.kind === "album"
        ? item.id
        : item.kind === "track"
          ? (trackIndex().get(item.id)?.release ?? "")
          : "",
    );
    if (album) return <Artwork album={album} thumbnail />;
    if (item.kind === "artist") {
      const image = artistPresentationImage("discography", (kind) => library.image(item.id, kind));
      if (image) return <img src={image} alt="" decoding="async" loading="lazy" />;
    }
    return undefined;
  }
  function open(item: HomeMediaItem) {
    if (!current()) return;
    if (item.kind === "genre") {
      if (onGenre) onGenre(item.title);
      else window.location.hash = "#/genres";
      return;
    }
    if (item.kind === "radio" || item.kind === "podcast") {
      window.location.hash = item.kind === "radio" ? "#/radio" : "#/podcasts";
      return;
    }
    if (
      item.kind &&
      ["album", "track", "artist"].includes(item.kind) &&
      referenceSource(item.id) === library.source()
    )
      window.location.hash = `#/${item.kind}/${encodeURIComponent(item.id)}`;
  }
  function play(item: HomeMediaItem) {
    if (
      current() &&
      item.playable !== false &&
      item.kind &&
      ["album", "track", "artist"].includes(item.kind) &&
      referenceSource(item.id) === library.source()
    )
      void library.player.startReference(item.id);
  }
  return { artwork, open, play };
}
