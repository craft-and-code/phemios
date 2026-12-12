import { referenceSource } from "../library/sources";
import type { Album } from "../library/types";
import { Artwork } from "./Artwork";
import { CoverPreviewView } from "./CoverPreviewView";
import { useLibrary } from "../library/context";
/** Enlarge the catalogue artwork; opening the dialog requests its stored original. */
export function CoverPreview(props: { album: Album; onClose: () => void }) {
  const library = useLibrary();
  return (
    <CoverPreviewView
      title={props.album.title}
      image={library.image(props.album.reference, "cover")}
      loadImage={
        library.demo
          ? undefined
          : (signal) => library.originalImage(props.album.reference, "cover", signal)
      }
      fallback={<Artwork album={props.album} />}
      application={{
        controls: library.applicationControls,
        allowed: ({ owner, source }) =>
          library.sessionFor(props.album.reference) === owner &&
          referenceSource(props.album.reference) === source,
      }}
      onClose={props.onClose}
    />
  );
}
