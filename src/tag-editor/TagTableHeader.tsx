import { createSignal, For } from "solid-js";
import { createListDrag } from "../components/list-drag";
import { Icon } from "../components/Icon";
import { t } from "../i18n";
import type { createTagTable, TagColumn } from "./table-state";
/** Header clicks sort; pointer/native drags and Alt+arrows move the complete column. */
export function TagTableHeader(props: {
  table: ReturnType<typeof createTagTable>;
  enabled: boolean;
}) {
  const table = props.table,
    [edge, setEdge] = createSignal<{ key: string; before: boolean }>();
  let root!: HTMLTableRowElement,
    suppress = false;
  const destination = (hit: Element | null, x: number) => {
    const header = hit?.closest<HTMLElement>("th[data-tag-column]");
    if (!header || header.parentElement !== root) return;
    const key = header.dataset.tagColumn!,
      rect = header.getBoundingClientRect();
    return { key, before: x < rect.left + rect.width / 2 };
  };
  const drag = createListDrag({
    identity: () => table,
    enabled: () => props.enabled,
    contains: (key) => table.columns().some(([field]) => field === key),
    start: () => {},
    end: () => setEdge(undefined),
    rowSelector: "th[data-tag-column]",
    previewClass: "tag-drag-preview",
    over: (hit, _y, x) => setEdge(destination(hit, x)),
    drop: (key, hit, _y, x) => {
      const to = destination(hit, x);
      if (to) {
        const keys = table.columns().map(([field]) => field);
        table.moveColumn(key, to.before ? to.key : keys[keys.indexOf(to.key as TagColumn) + 1]);
      }
    },
  });
  return (
    <thead>
      <tr
        ref={(node) => {
          root = node;
        }}
        onDragOver={drag.nativeOver}
        onDrop={drag.nativeDrop}
      >
        <th scope="col" class="tag-grip-column">
          <span class="sr-only">{t("Déplacement")}</span>
        </th>
        <th scope="col" class="tag-cover-column">
          <span class="sr-only">{t("Pochette")}</span>
        </th>
        <For each={table.columns()}>
          {([key, label]) => (
            <th
              scope="col"
              data-tag-column={key}
              aria-sort={
                table.sort()?.field === key
                  ? table.sort()?.descending
                    ? "descending"
                    : "ascending"
                  : "none"
              }
              classList={{
                "tag-column-dragged": drag.dragged() === key,
                "tag-column-before": edge()?.key === key && edge()?.before === true,
                "tag-column-after": edge()?.key === key && edge()?.before === false,
              }}
            >
              <button
                type="button"
                class="tag-column-title"
                draggable={props.enabled}
                aria-label={t("Trier par {0}", t(label))}
                title={t(
                  "Cliquer pour trier · glisser pour déplacer · Alt + flèches gauche/droite",
                )}
                onPointerDown={(event) => {
                  suppress = false;
                  drag.pointerDown(event, key);
                }}
                onPointerMove={(event) => {
                  drag.pointerMove(event);
                  suppress = suppress || !!drag.dragged();
                }}
                onPointerUp={(event) => {
                  suppress = suppress || !!drag.dragged();
                  drag.pointerUp(event);
                }}
                onPointerCancel={drag.cancel}
                onLostPointerCapture={drag.cancel}
                onDragStart={(event) => {
                  drag.nativeStart(event, key, event.currentTarget.closest("th")!);
                  event.dataTransfer?.setData("text/plain", key);
                }}
                onDragEnd={drag.cancel}
                onClick={() => {
                  if (suppress) {
                    suppress = false;
                    return;
                  }
                  table.sortBy(key);
                }}
                onKeyDown={(event) => {
                  if (
                    !props.enabled ||
                    !event.altKey ||
                    !["ArrowLeft", "ArrowRight"].includes(event.key)
                  )
                    return;
                  event.preventDefault();
                  const keys = table.columns().map(([field]) => field),
                    at = keys.indexOf(key);
                  if (event.key === "ArrowLeft" && at > 0) table.moveColumn(key, keys[at - 1]);
                  if (event.key === "ArrowRight" && at < keys.length - 1)
                    table.moveColumn(key, keys[at + 2]);
                }}
              >
                {t(label)}
                <span class="tag-sort-indicator">
                  <Icon
                    name={
                      table.sort()?.field === key && table.sort()?.descending
                        ? "chevron-down"
                        : "chevron-up"
                    }
                  />
                </span>
              </button>
            </th>
          )}
        </For>
      </tr>
    </thead>
  );
}
