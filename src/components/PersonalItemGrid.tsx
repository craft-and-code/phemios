import { For, type JSX } from "solid-js";
import { AlbumCardView } from "./AlbumCardView";
import { entityKindLabel } from "./entity-kind-label";
import type { PersonalItem } from "../library/personal-items";
/** Hosts own artwork, playback and optional rating summaries; cards share one geometry. */
export interface PersonalItemGridProps {
  items: readonly PersonalItem[];
  artwork: (item: PersonalItem) => JSX.Element;
  actions: (item: PersonalItem) => JSX.Element;
  source?: ((item: PersonalItem) => JSX.Element) | undefined;
  summary?: ((item: PersonalItem) => JSX.Element) | undefined;
}
/** Native-free artist/album/track cards never infer a rating from a favourite. */
export function PersonalItemGrid(props: PersonalItemGridProps) {
  return (
    <div class="album-grid">
      <For each={props.items}>
        {(item) => (
          <AlbumCardView
            href={`#/${item.kind === "track" ? "track" : item.kind === "album" ? "album" : "artist"}/${encodeURIComponent(item.reference)}`}
            reference={item.kind === "album" ? item.reference : undefined}
            title={item.title}
            audioFormat={item.audioFormat}
            year={item.metadata}
            artwork={props.artwork(item)}
            source={props.source?.(item)}
            rating={
              props.summary ? (
                props.summary(item)
              ) : (
                <small class="personal-entity-kind">{entityKindLabel(item.kind)}</small>
              )
            }
            actions={props.actions(item)}
          />
        )}
      </For>
    </div>
  );
}
