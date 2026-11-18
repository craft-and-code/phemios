import type { GlobalKind } from "../library/global-search";
import { Icon } from "./Icon";

/** A centered fallback for entities without a known artwork reference. */
export function GlobalSearchArtwork(props: { kind: GlobalKind; title: string }) {
  return (
    <div class="artwork real-art global-search-artwork" role="img" aria-label={props.title}>
      <Icon
        name={
          props.kind === "artists" ? "users" : props.kind === "collections" ? "library" : "disc"
        }
      />
    </div>
  );
}
