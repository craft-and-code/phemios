import { albumFormatLabel } from "../library/album-format";
import { RatingSummary } from "./RatingSummary";
import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import type { Album } from "../library/types";
import { Artwork } from "./Artwork";
import { SourceBadge } from "./SourceBadge";
import { CoverPlay } from "./CoverPlay";
import { AlbumCardView } from "./AlbumCardView";
/** Separate links and playback avoid nested interactive controls in grid and list layouts. */
export function AlbumCard(props: {
  album: Album;
  withFavourite?: boolean | undefined;
  unplayed?: boolean | undefined;
  rating?: number | undefined;
  priority?: boolean | undefined;
  composerCredit?: string | undefined;
  heading?: JSX.Element;
  details?: JSX.Element;
}) {
  const href = () => `#/album/${encodeURIComponent(props.album.reference)}`;
  return (
    <AlbumCardView
      href={href()}
      reference={props.album.reference}
      title={props.album.title}
      composerCredit={props.composerCredit}
      heading={props.heading}
      details={props.details}
      audioFormat={albumFormatLabel(props.album.audioFormats)}
      year={props.album.year ?? t("Année inconnue")}
      discCount={props.album.discCount}
      releaseCategory={props.album.releaseCategory}
      artwork={
        <Artwork album={props.album} unplayed={props.unplayed} priority={!!props.priority} />
      }
      source={<SourceBadge reference={props.album.reference} />}
      rating={
        <Show when={props.rating !== undefined}>
          <RatingSummary kind="album" value={props.rating} />
        </Show>
      }
      actions={
        <CoverPlay
          reference={props.album.reference}
          title={props.album.title}
          withFavourite={props.withFavourite}
        />
      }
    />
  );
}
