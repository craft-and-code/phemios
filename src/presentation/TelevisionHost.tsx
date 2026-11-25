import { Show } from "solid-js";
import { useLibrary } from "../library/context";
import { PlaybackPage } from "../views/PlaybackPage";
import { TelevisionDocument } from "./TelevisionDocument";
/** Reuse Playback in a separate document without moving the Mac UI or creating another player. */
export function TelevisionHost() {
  const library = useLibrary();
  return (
    <Show when={library.television.target()} keyed>
      {(target) => (
        <TelevisionDocument target={target} onReady={library.television.ready}>
          <PlaybackPage presentationOnly visible onYear={() => {}} videoArtist={undefined} />
        </TelevisionDocument>
      )}
    </Show>
  );
}
