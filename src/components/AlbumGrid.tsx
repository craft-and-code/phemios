import { EmptyState } from "./EmptyState";
import { MissingAlbumCard } from "./MissingAlbumCard";
import type { MissingAlbum } from "../library/missing";
import { createKeyedRows } from "../library/keyed-rows";
import { albumEntries } from "../library/album-order";
import { t } from "../i18n";
import { AlbumCard } from "./AlbumCard";
import { createMemo, For, Show, type JSX } from "solid-js";
import type { Album } from "../library/types";

/** Each local edition keeps its own identity and cover when opening details. */
export function AlbumGrid(props: {
  albums: readonly Album[];
  withFavourite?: boolean | undefined;
  unplayed?: ((album: Album) => boolean) | undefined;
  coverSize?: number | undefined;
  missing?: readonly MissingAlbum[];
  reverse?: boolean;
  chronological?: boolean;
  emptyIcon?: string;
  rating?: (album: Album) => number;
  visibleArtwork?: boolean | undefined;
  composerCredit?: ((album: Album) => string | undefined) | undefined;
  heading?: ((album: Album) => JSX.Element) | undefined;
  details?: ((album: Album) => JSX.Element) | undefined;
}) {
  const coverSize = createMemo(() => props.coverSize);
  const rows = createKeyedRows(
    () => albumEntries(props.albums, props.missing, props.chronological, props.reverse),
    (entry) => entry.album.reference,
  );
  return (
    <Show
      when={props.albums.length || props.missing?.length}
      fallback={
        <EmptyState icon={props.emptyIcon ?? "disc"}>
          {t("Aucun album dans cette sélection.")}
        </EmptyState>
      }
    >
      <div
        class="album-grid"
        classList={{ "album-grid-sized": !!coverSize() }}
        style={coverSize() ? { "--album-cover-min": `${coverSize()}px` } : undefined}
      >
        <For each={rows.keys()}>
          {(reference) => {
            const entry = rows.row(reference);
            const album = () => entry().album;
            return (
              <Show
                when={entry().missing}
                fallback={
                  <AlbumCard
                    album={album()}
                    composerCredit={props.composerCredit?.(album())}
                    heading={props.heading?.(album())}
                    details={props.details?.(album())}
                    withFavourite={props.withFavourite}
                    priority={props.visibleArtwork}
                    unplayed={props.unplayed?.(album())}
                    rating={props.rating?.(album())}
                  />
                }
              >
                {(missing) => <MissingAlbumCard album={missing()} />}
              </Show>
            );
          }}
        </For>
      </div>
    </Show>
  );
}
