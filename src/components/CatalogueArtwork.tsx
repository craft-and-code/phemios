import { Show, createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { useLibrary } from "../library/context";
import { PersonalArtwork } from "./PersonalArtwork";
import { Icon } from "./Icon";
import { Artwork } from "./Artwork";

/** Known edition references can use the shared artwork cache without a resident album row. */
export function CatalogueArtwork(props: { reference: string; class?: string }) {
  const library = useLibrary();
  const [visible, setVisible] = createSignal(false);
  const kind = () => (props.reference.startsWith("artist:") ? "portrait" : "cover");
  createEffect(() => {
    const ref = props.reference;
    if (!visible() || !library.sessionFor(ref)) return;
    onCleanup(untrack(() => library.prioritizeVisibleArtwork(ref, [kind()])));
  });
  return (
    <PersonalArtwork reference={props.reference} observe={(_ref, visible) => setVisible(visible)}>
      <Show
        when={!props.class && library.albums().find((album) => album.reference === props.reference)}
        fallback={
          <div class={["artwork real-art", props.class].filter(Boolean).join(" ")}>
            <Show
              when={library.image(props.reference, kind())}
              fallback={
                <span class="cover-fallback">
                  <Icon name={kind() === "portrait" ? "users" : "disc"} />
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
