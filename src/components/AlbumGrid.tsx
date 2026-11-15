import { EmptyState } from "./EmptyState";
import { MissingAlbumCard } from "./MissingAlbumCard";
import type { MissingAlbum } from "../library/missing";
import { createKeyedRows } from "../library/keyed-rows";
import { albumEntries } from "../library/album-order";
import { t } from "../i18n";
import { AlbumCard } from "./AlbumCard";
import { For, Show, type JSX } from "solid-js";
import type { Album } from "../library/types";

/** Each local edition keeps its own identity and cover when opening details. */
export function AlbumGrid(props: {
  albums: readonly Album[];
  compact?: boolean | undefined;
  unplayed?: ((album: Album) => boolean) | undefined;
  coverSize?: number | undefined;
  missing?: readonly MissingAlbum[];
  reverse?: boolean;
  chronological?: boolean;
  emptyIcon?: string;
  rating?: (album: Album) => number;
  visibleArtwork?: boolean | undefined;
  heading?: ((album: Album) => JSX.Element) | undefined;
  details?: ((album: Album) => JSX.Element) | undefined;
}) {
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
        style={props.coverSize ? { "--album-cover-min": `${props.coverSize}px` } : undefined}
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
                    heading={props.heading?.(album())}
                    details={props.details?.(album())}
                    compact={props.compact}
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
