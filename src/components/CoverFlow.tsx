import { CoverFlowView, type CoverFlowViewProps } from "./CoverFlowView";
import { Artwork } from "./Artwork";
import { SourceBadge } from "./SourceBadge";
import { CoverPlay } from "./CoverPlay";
import type { Album } from "../library/types";
/** Native ownership remains in the shared artwork and playback adapters. */
export function CoverFlow(
  props: Omit<CoverFlowViewProps, "artwork" | "source" | "actions"> & {
    unplayed?: ((album: Album) => boolean) | undefined;
  },
) {
  return (
    <CoverFlowView
      {...props}
      artwork={(row) => <Artwork album={row} unplayed={props.unplayed?.(row)} />}
      source={(row) => <SourceBadge reference={row.reference} />}
      actions={(row) => <CoverPlay reference={row.reference} title={row.title} />}
    />
  );
}
