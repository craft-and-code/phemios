import { t } from "../i18n";
import { createMemo, type JSX } from "solid-js";
import { ArtistSlideshow, type ArtistSlide, type SlideshowApplication } from "./ArtistSlideshow";
import type { ImageFacts } from "../library/detail-format";

/** A single album cover uses the same full-window image viewer as a gallery. */
export function CoverPreviewView(props: {
  title: string;
  image?: string | undefined;
  imageFacts?: ImageFacts | undefined;
  loadImage?: ArtistSlide["load"];
  fallback: JSX.Element;
  application?: SlideshowApplication | undefined;
  onClose: () => void;
}) {
  const slides = createMemo<readonly ArtistSlide[]>(() => {
    const url = props.image,
      load = props.loadImage;
    return url || load
      ? [
          {
            id: "cover",
            title: t("Pochette : {0}", props.title),
            ...(url ? { url } : {}),
            ...(load ? { load } : {}),
            imageFacts: props.imageFacts,
          },
        ]
      : [];
  });
  return (
    <ArtistSlideshow
      cover
      title={props.title}
      slides={slides()}
      durationMs={0}
      fallback={props.fallback}
      application={props.application}
      onClose={props.onClose}
    />
  );
}
