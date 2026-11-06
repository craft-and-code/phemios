import { AlbumGrid } from "./AlbumGrid";
import { CoverFlow } from "./CoverFlow";
import { createMemo } from "solid-js";
import { filterAlbums } from "../library/filtering";
import { createCollectionAlbums } from "../library/collection-albums";
import { useLibrary } from "../library/context";
import { CollectionAlbumsView } from "./CollectionAlbumsView";
/** Owner-bound data acquisition delegates every presentation to the same content view. */
export function CollectionAlbums(props: {
  name: string;
  id?: string | undefined;
  compact: boolean;
  onBack?: (() => void) | undefined;
  query?: string | undefined;
}) {
  const library = useLibrary();
  const read = createCollectionAlbums(() => {
    const session = library.session();
    return session
      ? {
          name: props.name,
          id: props.id,
          session,
          source: library.source(),
          albums: library.albums(),
        }
      : false;
  });
  const filtered = createMemo(() => {
    const albums = read.current();
    return albums
      ? filterAlbums(albums, library.artists(), {
          mode: "none",
          years: [0, 9999],
          alphabet: [0, 26],
          includeUnknownYear: true,
          query: props.query ?? "",
        })
      : undefined;
  });
  return (
    <CollectionAlbumsView
      name={props.name}
      albums={filtered()}
      loading={read.loading()}
      error={read.error()}
      grid={(albums, compact) => <AlbumGrid albums={albums} compact={compact} />}
      flow={(albums, position, reverse) => (
        <CoverFlow albums={albums} position={position} reverse={reverse} />
      )}
      compact={props.compact}
      onBack={() => props.onBack?.()}
    />
  );
}
