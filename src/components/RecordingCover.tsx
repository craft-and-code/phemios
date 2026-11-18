import { Show } from "solid-js";
import { musicEntityLink } from "../library/music-entity";
import type { Album } from "../library/types";
import { Artwork } from "./Artwork";
import { CoverPlay } from "./CoverPlay";
import { RecordingArtworkPlaceholder } from "./RecordingHero";

/** An associated local track supplies all three cover actions, including direct recording entry. */
export function RecordingCover(props: {
  track: { reference: string; title: string };
  album: Album | undefined;
}) {
  return (
    <div class="detail-cover-actions">
      <Show when={props.album} fallback={<RecordingArtworkPlaceholder title={props.track.title} />}>
        {(album) => (
          <a href={musicEntityLink(album().reference)}>
            <Artwork album={album()} priority />
          </a>
        )}
      </Show>
      <CoverPlay reference={props.track.reference} title={props.track.title} />
    </div>
  );
}
