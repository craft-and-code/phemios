import { t } from "../i18n";
import type { JSX } from "solid-js";
import { ArtistSlideshow } from "./ArtistSlideshow";

/** A single album cover uses the same full-window image viewer as a gallery. */
export function CoverPreviewView(props: {
  title: string;
  image?: string | undefined;
  fallback: JSX.Element;
  onClose: () => void;
}) {
  return (
    <ArtistSlideshow
      cover
      title={props.title}
      slides={
        props.image
          ? [{ id: "cover", title: t("Pochette : {0}", props.title), url: props.image }]
          : []
      }
      durationMs={0}
      fallback={props.fallback}
      onClose={props.onClose}
    />
  );
}
