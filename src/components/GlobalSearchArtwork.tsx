import { Show } from "solid-js";
import type { GlobalKind } from "../library/global-search";
import { Icon } from "./Icon";

/** Resident artwork only; the source engine supplies the related edition identity. */
export function GlobalSearchArtwork(props: {
  kind: GlobalKind;
  title: string;
  image?: string | undefined;
}) {
  return (
    <div class="artwork real-art global-search-artwork" role="img" aria-label={props.title}>
      <Show
        when={props.image}
        fallback={
          <Icon
            name={
              props.kind === "artists" ? "users" : props.kind === "collections" ? "library" : "disc"
            }
          />
        }
      >
        {(image) => <img src={image()} alt="" decoding="async" />}
      </Show>
    </div>
  );
}
