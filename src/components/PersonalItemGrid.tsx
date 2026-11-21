import { createMemo, For, mergeProps, type JSX } from "solid-js";
import { AlbumCardView } from "./AlbumCardView";
import { entityKindLabel } from "./entity-kind-label";
import { createKeyedRows } from "../library/keyed-rows";
import type { PersonalItem } from "../library/personal-items";
/** Hosts own artwork, playback and optional rating summaries; cards share one geometry. */
export interface PersonalItemGridProps {
  items: readonly PersonalItem[];
  artwork: (item: PersonalItem) => JSX.Element;
  actions: (item: PersonalItem) => JSX.Element;
  source?: ((item: PersonalItem) => JSX.Element) | undefined;
  details?: ((item: PersonalItem) => JSX.Element) | undefined;
  summary?: ((item: PersonalItem) => JSX.Element) | undefined;
}
/** Native-free artist/album/track/label cards never infer a rating from a favourite. */
export function PersonalItemCard(
  props: Omit<PersonalItemGridProps, "items"> & { item: PersonalItem },
) {
  // Keep the cover controls mounted while their live item fields update.
  const item = mergeProps(() => props.item);
  const actions = props.actions(item);
  return (
    <AlbumCardView
      href={`#/${item.kind}/${encodeURIComponent(item.reference)}`}
      reference={item.reference}
      title={item.title}
      audioFormat={item.audioFormat}
      year={item.metadata}
      artwork={props.artwork(item)}
      source={props.source?.(item)}
      details={props.details?.(item)}
      rating={
        props.summary ? (
          props.summary(item)
        ) : (
          <small class="card-rating personal-entity-kind">{entityKindLabel(item.kind)}</small>
        )
      }
      actions={actions}
    />
  );
}

export function PersonalItemGrid(props: PersonalItemGridProps) {
  const rows = createKeyedRows(
    () => props.items,
    (item) => item.reference,
  );
  return (
    <div class="album-grid">
      <For each={rows.keys()}>
        {(key) => {
          const item = createMemo(rows.row(key));
          return (
            <PersonalItemCard
              item={item()}
              artwork={props.artwork}
              source={props.source}
              actions={props.actions}
              summary={props.summary}
              details={props.details}
            />
          );
        }}
      </For>
    </div>
  );
}
