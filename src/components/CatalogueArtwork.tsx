import { artistThumbnailImage } from "../library/artist-presentation";
import { Show, createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { useLibrary } from "../library/context";
import { PersonalArtwork } from "./PersonalArtwork";
import { Icon } from "./Icon";
import { Artwork } from "./Artwork";
import { PlaylistArtwork } from "./PlaylistArtwork";
import type { QueueSearchItem } from "../library/queue-search";
import type { PlayableSelection } from "../library/playback-selection";

/** Known edition references can use the shared artwork cache without a resident album row. */
export function CatalogueArtwork(props: {
  reference: string;
  class?: string;
  label?: string;
  fallbackRelease?: string | undefined;
  fallbackIcon?: "video" | undefined;
}) {
  const library = useLibrary();
  const [visible, setVisible] = createSignal(false);
  const kind = () => (props.reference.startsWith("artist:") ? "portrait" : "cover");
  const image = () =>
    kind() === "portrait"
      ? artistThumbnailImage((type) => library.image(props.reference, type))
      : library.image(props.reference, kind());
  createEffect(() => {
    const ref = props.reference;
    if (!visible() || !library.sessionFor(ref)) return;
    onCleanup(
      untrack(() =>
        library.prioritizeVisibleArtwork(
          ref,
          kind() === "portrait" ? ["portrait", "background"] : [kind()],
        ),
      ),
    );
  });
  createEffect(() => {
    const fallback = props.fallbackRelease;
    if (!visible() || !fallback || image() || !library.sessionFor(fallback)) return;
    onCleanup(untrack(() => library.prioritizeVisibleArtwork(fallback, ["cover"])));
  });
  return (
    <PersonalArtwork reference={props.reference} observe={(_ref, visible) => setVisible(visible)}>
      <Show
        when={
          library.demo &&
          !props.class &&
          library.albums().find((album) => album.reference === props.reference)
        }
        fallback={
          <div
            class={["artwork real-art", props.class].filter(Boolean).join(" ")}
            role={props.label ? "img" : undefined}
            aria-label={props.label}
          >
            <Show
              when={
                image() ?? (props.fallbackRelease && library.image(props.fallbackRelease, "cover"))
              }
              fallback={
                <span class="cover-fallback" title={library.imageError(props.reference, kind())}>
                  <Icon name={props.fallbackIcon ?? (kind() === "portrait" ? "users" : "disc")} />
                </span>
              }
            >
              {(url) => <img src={url()} alt="" decoding="async" draggable={false} />}
            </Show>
          </div>
        }
      >
        {(album) => <Artwork album={album()} thumbnail />}
      </Show>
    </PersonalArtwork>
  );
}

function CataloguePlaylistArtwork(props: { references: readonly string[] }) {
  const library = useLibrary();
  return (
    <PlaylistArtwork
      covers={props.references.map((reference) => library.image(reference, "cover"))}
      observe={() => {
        const stops = untrack(() =>
          props.references.map((reference) =>
            library.prioritizeVisibleArtwork(reference, ["cover"]),
          ),
        );
        return () => stops.forEach((stop) => stop());
      }}
    />
  );
}

/** Shared picker thumbnails load on visibility and retain an icon when no cover is known. */
export function queueSearchArtwork(row: QueueSearchItem) {
  if (row.covers?.length) return <CataloguePlaylistArtwork references={row.covers} />;
  const reference = row.album ?? (row.reference?.startsWith("artist:") ? row.reference : undefined);
  return reference ? <CatalogueArtwork reference={reference} /> : undefined;
}

/** Current-queue entries retain the exact edition selected for playback. */
export function queueTrackArtwork(row: PlayableSelection) {
  return row.album ? (
    <CatalogueArtwork
      reference={row.album.reference}
      fallbackIcon={row.video ? "video" : undefined}
    />
  ) : undefined;
}
