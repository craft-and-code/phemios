import type { JSX } from "solid-js";
import { t } from "../i18n";
/** A resident current-track summary keeps separation from the preceding biography. */
export function ArtistPlaybackSummary(props: {
  reference: string;
  number: number | undefined;
  title: string;
  album: string;
  paused: boolean;
  bars: JSX.Element;
}) {
  return (
    <div class="artist-playing track-heading">
      <span class="track-number">{props.number}.</span>
      {props.bars}
      <a class="track-title" href={`#/track/${encodeURIComponent(props.reference)}`}>
        {props.title}
      </a>
      <small>
        {props.paused ? t("En pause") : t("En lecture")} · {props.album}
      </small>
    </div>
  );
}
