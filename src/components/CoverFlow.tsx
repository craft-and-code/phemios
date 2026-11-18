import { CoverFlowView, type CoverFlowViewProps } from "./CoverFlowView";
import { Artwork } from "./Artwork";
import { SourceBadge } from "./SourceBadge";
import { CoverPlay } from "./CoverPlay";
import type { Album } from "../library/types";
import type { JSX } from "solid-js";
/** Native ownership remains in the shared artwork and playback adapters. */
export function CoverFlow(
  props: Omit<CoverFlowViewProps, "artwork" | "source" | "actions"> & {
    unplayed?: ((album: Album) => boolean) | undefined;
    albumArtwork?: (album: Album) => JSX.Element;
    albumActions?: (album: Album) => JSX.Element;
    visibleArtwork?: boolean | undefined;
    withFavourite?: boolean | undefined;
  },
) {
  return (
    <CoverFlowView
      {...props}
      artwork={(row) =>
        props.albumArtwork ? (
          props.albumArtwork(row)
        ) : (
          <Artwork album={row} unplayed={props.unplayed?.(row)} priority={!!props.visibleArtwork} />
        )
      }
      source={(row) => <SourceBadge reference={row.reference} />}
      actions={(row) => (
        <>
          <CoverPlay
            reference={row.reference}
            title={row.title}
            withFavourite={props.withFavourite}
          />
          {props.albumActions?.(row)}
        </>
      )}
    />
  );
}
