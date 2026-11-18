import { AlbumUnplayed } from "./AlbumUnplayed";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { Show, createEffect, createSignal, onMount, onCleanup, untrack } from "solid-js";
import { referenceSource } from "../library/sources";
import type { Album } from "../library/types";
import { useLibrary } from "../library/context";
/** Stable squares reuse resident object URLs; scrolling never fetches a cover. */
export function Artwork(props: {
  album: Album;
  compact?: boolean;
  unplayed?: boolean | undefined;
  thumbnail?: boolean;
  priority?: boolean;
}) {
  const library = useLibrary();
  let root: HTMLDivElement | undefined;
  const [visible, setVisible] = createSignal(false);
  onMount(() => {
    if (!props.priority || !root) return;
    if (typeof IntersectionObserver !== "function") return setVisible(true);
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting), {
      root: root.closest("[data-navigation-scroll], main"),
      rootMargin: "320px 0px",
    });
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  });
  createEffect(() => {
    if (!visible() || !props.album.cover || library.demo) return;
    const ref = props.album.reference;
    if (!library.sessionFor(ref) || !library.publicSnapshot(referenceSource(ref))) return;
    onCleanup(untrack(() => library.prioritizeVisibleArtwork(ref, ["cover"])));
  });
  const index = () =>
    ["blue", "islands", "edges", "dawn", "first", "lines"].indexOf(props.album.reference);
  return (
    <div
      ref={(value) => {
        root = value;
      }}
      class="artwork"
      classList={{ compact: props.compact ?? false, "real-art": !library.demo }}
      data-palette={Math.max(0, index()) % 6}
      role="img"
      aria-label={t("Pochette : {0}", props.album.title)}
    >
      <Show
        when={library.demo}
        fallback={
          <Show
            when={library.image(props.album.reference, "cover")}
            fallback={
              <span
                class="cover-fallback"
                title={library.imageError(props.album.reference, "cover")}
              >
                <Show
                  when={props.thumbnail}
                  fallback={
                    props.album.cover && !library.imageError(props.album.reference, "cover")
                      ? t("Chargement de la pochette…")
                      : t("Pochette indisponible")
                  }
                >
                  <Icon name="disc" />
                </Show>
              </span>
            }
          >
            {(url) => <img src={url()} alt="" decoding="async" />}
          </Show>
        }
      >
        <span>{props.album.title}</span>
        <small>{library.artists().find((a) => a.reference === props.album.artist)?.name}</small>
      </Show>
      <AlbumUnplayed visible={props.unplayed} />
    </div>
  );
}
