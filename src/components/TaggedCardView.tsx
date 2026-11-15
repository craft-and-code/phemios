import type { JSX } from "solid-js";
import type { TagCard } from "../library/tag-cards";
import { AlbumCardView } from "./AlbumCardView";
import { entityKindLabel } from "./entity-kind-label";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** Reserve the same artwork column while the tagged identity is confirmed. */
export function TaggedCardPlaceholder(props: { children?: JSX.Element }) {
  return (
    <div class="album-card tagged-placeholder">
      <div class="artwork real-art tagged-artwork">
        <span class="cover-fallback">
          <Icon name="tags" />
        </span>
      </div>
      {props.children}
    </div>
  );
}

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
      year={props.card.kind === "label" ? t("Label") : entityKindLabel(props.card.kind)}
      audioFormat={props.card.audioFormat}
      artwork={props.artwork}
      source={props.source}
      actions={props.actions}
    />
  );
}
