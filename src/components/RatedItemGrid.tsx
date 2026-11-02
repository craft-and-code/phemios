import { For, type JSX } from "solid-js";
import { AlbumCardView } from "./AlbumCardView";
import { RatingSummary, type RatingKind } from "./RatingSummary";
/** Read-only metadata for the rated entity; artwork and playback stay with the host. */
export interface RatedItem {
  reference: string;
  kind: RatingKind;
  title: string;
  metadata: string;
  rating?: number | null | undefined;
}
/** Reuses catalogue card geometry without a native, annotation or playback service. */
export function RatedItemGrid(props: {
  items: readonly RatedItem[];
  artwork: (item: RatedItem) => JSX.Element;
  actions: (item: RatedItem) => JSX.Element;
  source?: ((item: RatedItem) => JSX.Element) | undefined;
}) {
  return (
    <div class="album-grid">
      <For each={props.items}>
        {(item) => (
          <AlbumCardView
            href={`#/${item.kind === "track" ? "track" : item.kind === "album" ? "album" : "artist"}/${encodeURIComponent(item.reference)}`}
            title={item.title}
            year={item.metadata}
            artwork={props.artwork(item)}
            source={props.source?.(item)}
            rating={<RatingSummary kind={item.kind} value={item.rating} />}
            actions={props.actions(item)}
          />
        )}
      </For>
    </div>
  );
}
