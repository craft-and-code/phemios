import type { JSX } from "solid-js";
import type { TagCard } from "../library/tag-cards";
import { AlbumCardView } from "./AlbumCardView";
import { entityKindLabel } from "./entity-kind-label";
/** Tagged identities use the catalog card's exact artwork, action and compact-row geometry. */
export function TaggedCardView(props: {
  card: TagCard;
  artwork: JSX.Element;
  source?: JSX.Element;
  actions: JSX.Element;
}) {
  return (
    <AlbumCardView
      href={`#/${props.card.kind}/${encodeURIComponent(props.card.reference)}`}
      reference={props.card.reference}
      title={props.card.label}
      year={entityKindLabel(props.card.kind)}
      audioFormat={props.card.audioFormat}
      artwork={props.artwork}
      source={props.source}
      actions={props.actions}
    />
  );
}
