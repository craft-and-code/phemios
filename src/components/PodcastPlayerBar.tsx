import { useLibrary } from "../library/context";
import { PodcastPlayerBarView } from "./PodcastPlayerBarView";

/** Supplies the current podcast controller to the shared footer presentation. */
export function PodcastPlayerBar(props: { playbackView: boolean }) {
  return <PodcastPlayerBarView player={useLibrary().podcast} playbackView={props.playbackView} />;
}
