import { createMemo, For } from "solid-js";
import { t } from "../i18n";
import type { CatalogTrack } from "../library/track-page";
import { Icon } from "./Icon";
import { createObjectListDrag } from "./object-list-drag";

/** Reorder the workshop draft without changing which tracks are kept. */
export function WorkshopKeptTracks(props: {
  kept: ReadonlyMap<string, CatalogTrack>;
  busy: boolean;
  onMove: (track: string, before?: string) => void;
  onRemove: (track: CatalogTrack) => void;
}) {
  let list!: HTMLUListElement;
  const items = createMemo(() => [...props.kept.keys()]);
  const disabled = () => props.busy || items().length < 2;
  const drag = createObjectListDrag(
    {
      get items() {
        return items();
      },
      get identity() {
        return props.kept;
      },
      get disabled() {
        return disabled();
      },
      onReorder: props.onMove,
    },
    () => list,
  );
  return (
    <ul
      class="workshop-kept-list"
      ref={(element) => {
        list = element;
      }}
    >
      <For each={[...props.kept.values()]}>
        {(track, index) => {
          const reference = track.reference;
          return (
            <li
              data-object-item={reference}
              classList={{
                "list-drag-source": drag.dragged() === reference,
                "list-drop-before": drag.edge(reference) === "before",
                "list-drop-after": drag.edge(reference) === "after",
              }}
            >
              <button
                type="button"
                class="icon-button workshop-kept-grip"
                disabled={disabled()}
                aria-label={t("Déplacer {0}", track.title)}
                title={t("Glisser pour déplacer · flèches haut/bas au clavier")}
                onPointerDown={(event) => drag.pointerDown(event, reference)}
                onPointerMove={drag.pointerMove}
                onPointerUp={drag.pointerUp}
                onPointerCancel={drag.cancel}
                onLostPointerCapture={drag.cancel}
                onKeyDown={(event) => {
                  if (disabled() || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
                  event.preventDefault();
                  const step = event.key === "ArrowUp" ? -1 : 1;
                  const destination = index() + step;
                  if (destination < 0 || destination >= items().length) return;
                  const grip = event.currentTarget;
                  props.onMove(reference, items()[step < 0 ? destination : destination + 1]);
                  if (grip.ownerDocument.activeElement === grip.ownerDocument.body) grip.focus();
                }}
              >
                <Icon name="grip" />
              </button>
              <span>{track.title}</span>
              <button
                type="button"
                class="icon-button workshop-kept-remove"
                aria-label={t("Retirer {0}", track.title)}
                onClick={() => props.onRemove(track)}
              >
                <Icon name="close" />
              </button>
            </li>
          );
        }}
      </For>
    </ul>
  );
}
