import { createSignal, For, Show, type JSX } from "solid-js";
import { createListDrag } from "../components/list-drag";
import { movesListItem } from "../components/list-insertion";
import { Icon } from "../components/Icon";
import { t } from "../i18n";
import { TagCell } from "./TagCell";
import { TagTableHeader } from "./TagTableHeader";
import type { createTagEditor } from "./controller";
import type { createTagTable } from "./table-state";
import type { TagRow } from "./model";
/** A compact, naturally scrolling table with native range selection and insertion-line feedback. */
export function TagTable(props: {
  editor: ReturnType<typeof createTagEditor>;
  table: ReturnType<typeof createTagTable>;
  cover: (row: TagRow) => JSX.Element;
}) {
  const e = props.editor,
    table = props.table,
    [target, setTarget] = createSignal<{
      reference: string;
      edge: "before" | "after";
      before?: string;
    }>();
  let body!: HTMLTableSectionElement;
  const destination = (hit: Element | null, y: number) => {
    const row = hit?.closest<HTMLTableRowElement>("tr[data-tag-reference]");
    if (!row || row.parentElement !== body) return;
    const keys = table.rows().map((row) => row.reference),
      key = row.dataset.tagReference!,
      box = row.getBoundingClientRect();
    const before = y < box.top + box.height / 2 ? key : keys[keys.indexOf(key) + 1];
    if (before === undefined) return { reference: keys.at(-1)!, edge: "after" as const };
    return { reference: before, edge: "before" as const, before };
  };
  const drag = createListDrag({
    identity: e.identity,
    enabled: () => !!e.writable(),
    contains: (key) => table.rows().some((row) => row.reference === key),
    start: () => {},
    end: () => setTarget(undefined),
    rowSelector: "tr[data-tag-reference]",
    previewClass: "tag-drag-preview",
    over: (hit, y) => {
      const to = destination(hit, y);
      setTarget(
        to &&
          movesListItem(
            table.rows().map((row) => row.reference),
            drag.dragged() ?? "",
            to.before,
          )
          ? to
          : undefined,
      );
    },
    drop: (key, hit, y) => {
      const to = destination(hit, y);
      if (to) table.moveRow(key, to.before);
    },
  });
  return (
    <div
      class="tag-editor-scroll"
      role="region"
      aria-label={t("Tableau des tags")}
      tabindex="0"
      onKeyDown={(event) => {
        if ((event.target as Element).closest("input,textarea,button")) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
          event.preventDefault();
          table.selection.all();
        } else if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
          event.preventDefault();
          table.selection.move(event.key, event);
          body
            .querySelector<HTMLTableRowElement>(
              `tr[data-tag-reference="${CSS.escape(table.selection.active() ?? "")}"]`,
            )
            ?.focus();
        }
      }}
    >
      <table
        class="tag-editor-table"
        aria-multiselectable="true"
        style={{ width: `${62 + table.columns().reduce((sum, column) => sum + column[2], 0)}px` }}
      >
        <colgroup>
          <col style={{ width: "24px" }} />
          <col style={{ width: "38px" }} />
          <For each={table.columns()}>
            {([, , width]) => <col style={{ width: `${width}px` }} />}
          </For>
        </colgroup>
        <TagTableHeader table={table} enabled={!!e.writable()} />
        <tbody
          ref={(node) => {
            body = node;
          }}
          onDragOver={drag.nativeOver}
          onDrop={drag.nativeDrop}
        >
          <For each={table.rows()}>
            {(row) => (
              <tr
                data-tag-reference={row.reference}
                aria-selected={table.selection.contains(row.reference)}
                tabindex={table.selection.active() === row.reference ? 0 : -1}
                classList={{
                  "tag-row-selected": table.selection.contains(row.reference),
                  "list-drag-source": drag.dragged() === row.reference,
                  "tag-row-drop-before":
                    target()?.reference === row.reference && target()?.edge === "before",
                  "tag-row-drop-after":
                    target()?.reference === row.reference && target()?.edge === "after",
                }}
                onClick={(event) => {
                  if (!(event.target as Element).closest("input,textarea,[data-tag-action]"))
                    table.selection.click(row.reference, event);
                }}
              >
                <td class="tag-grip-column">
                  <button
                    type="button"
                    class="tag-row-grip"
                    data-tag-action
                    draggable={e.writable()}
                    disabled={!e.writable()}
                    aria-label={t("Déplacer {0}", row.file_name)}
                    title={t("Glisser pour déplacer · flèches haut/bas au clavier")}
                    onDragStart={(event) => {
                      drag.nativeStart(event, row.reference, event.currentTarget.closest("tr")!);
                      event.dataTransfer?.setData("text/plain", row.reference);
                    }}
                    onDragEnd={drag.cancel}
                    onPointerDown={(event) => drag.pointerDown(event, row.reference)}
                    onPointerMove={drag.pointerMove}
                    onPointerUp={drag.pointerUp}
                    onPointerCancel={drag.cancel}
                    onLostPointerCapture={drag.cancel}
                    onKeyDown={(event) => {
                      const index = table.rows().indexOf(row);
                      if (event.key === "ArrowUp" && index > 0) {
                        event.preventDefault();
                        table.moveRow(row.reference, table.rows()[index - 1]!.reference);
                      }
                      if (event.key === "ArrowDown" && index < table.rows().length - 1) {
                        event.preventDefault();
                        table.moveRow(row.reference, table.rows()[index + 2]?.reference);
                      }
                    }}
                  >
                    <Icon name="grip" />
                  </button>
                </td>
                <td class="tag-cover-column">
                  <div class="tag-row-cover" data-tag-action title={row.file_name}>
                    {props.cover(row)}
                  </div>
                </td>
                <For each={table.columns()}>
                  {([key, label]) => (
                    <td>
                      <Show
                        when={key === "title" && row.readOnly}
                        fallback={
                          <TagCell
                            label={`${t(label)} · ${row.file_name}`}
                            field={key}
                            placeholder={
                              key === "title" && row.snapshot.revision === null
                                ? row.file_name
                                : undefined
                            }
                            onActivate={(event) => table.cellClick(row.reference, key, event)}
                            values={row.draft[key] ?? []}
                            original={row.snapshot.fields[key] ?? []}
                            changed={e.changed(row, key)}
                            disabled={!e.writable() || !!row.readOnly}
                            onChange={(values) => e.change(row.reference, key, values)}
                            onRestore={() => e.restore(row.reference, key)}
                          />
                        }
                      >
                        <div class="tag-read-only" title={row.readOnly}>
                          {row.file_name}
                          <small>{row.readOnly}</small>
                        </div>
                      </Show>
                    </td>
                  )}
                </For>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
