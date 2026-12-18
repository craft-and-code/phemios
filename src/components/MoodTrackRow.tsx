import type { JSX } from "solid-js";
import { moodReason, type MoodPage } from "../library/moods";
import { CoverPlayView } from "./CoverPlayView";

/** Track navigation, queue append and immediate playback have independent hit targets. */
export function MoodTrackRow(props: {
  item: MoodPage["items"][number];
  returned?: boolean;
  artwork?: JSX.Element;
  append: JSX.Element;
  playDisabled: boolean;
  onPlay: () => Promise<void>;
}) {
  return (
    <li classList={{ "mood-track-returned": props.returned }}>
      <a
        data-mood-track={props.item.reference}
        href={`#/track/${encodeURIComponent(props.item.reference)}`}
      >
        {props.artwork}
        <strong>{props.item.title}</strong>
        <small>{moodReason(props.item.reason)}</small>
      </a>
      {props.append}
      <CoverPlayView
        variant="row"
        reference={props.item.reference}
        title={props.item.title}
        disabled={props.playDisabled}
        onPlay={props.onPlay}
      />
    </li>
  );
}
