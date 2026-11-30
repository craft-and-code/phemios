import { createMemo, createSignal } from "solid-js";
import { locale } from "../i18n";
import { createObjectListSelection } from "../components/object-list-selection";
import { reorderObjects } from "../library/object-list";
import { columns, cellText } from "./model";
import type { createTagEditor } from "./controller";
export type TagColumn = (typeof columns)[number][0];
/** Sorting is a view of manual order; explicit dragging adopts the visible order before moving. */
export function createTagTable(editor: ReturnType<typeof createTagEditor>) {
  const [order, setOrder] = createSignal<string[]>(columns.map(([key]) => key));
  const [sort, setSort] = createSignal<{ field: TagColumn; descending: boolean }>();
  const rows = createMemo(() => {
    const chosen = sort();
    if (!chosen) return editor.rows();
    const collator = new Intl.Collator(locale(), { numeric: true, sensitivity: "base" });
    return [...editor.rows()].sort((a, b) => {
      const left = cellText(chosen.field, a.draft[chosen.field]);
      const right = cellText(chosen.field, b.draft[chosen.field]);
      if (!left || !right) return left ? -1 : right ? 1 : 0;
      return collator.compare(left, right) * (chosen.descending ? -1 : 1);
    });
  });
  const selection = createObjectListSelection({
    get items() {
      return rows().map((row) => row.reference);
    },
    get selected() {
      return editor.selected()[0];
    },
    get selectedItems() {
      return editor.selected();
    },
    get disabled() {
      return !editor.writable();
    },
    get identity() {
      return editor.identity();
    },
    onSelect: (id) => editor.selectRows([id]),
    onSelectMany: (ids) => editor.selectRows(ids),
  });
  // Keep the armed cell bound to the exact selection generation, including toolbar changes.
  let clicked:
    | {
        reference: string;
        field: TagColumn;
        time: number;
        identity: ReturnType<typeof editor.identity>;
        selected: readonly string[];
      }
    | undefined;
  return {
    cellClick(
      reference: string,
      field: TagColumn,
      event: Pick<MouseEvent, "timeStamp" | "detail" | "ctrlKey" | "metaKey" | "shiftKey">,
    ) {
      if (!editor.writable()) return false;
      const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
      const edit =
        plain &&
        event.detail < 2 &&
        clicked?.reference === reference &&
        clicked.field === field &&
        clicked.identity === editor.identity() &&
        clicked.selected === editor.selected() &&
        editor.selected().length === 1 &&
        editor.selected()[0] === reference &&
        event.timeStamp - clicked.time > 500;
      selection.click(reference, event);
      clicked =
        plain && !edit
          ? {
              reference,
              field,
              time: event.timeStamp,
              identity: editor.identity(),
              selected: editor.selected(),
            }
          : undefined;
      return edit;
    },
    rows,
    sort,
    selection,
    columns: createMemo(() => order().flatMap((key) => columns.filter(([field]) => field === key))),
    sortBy(field: TagColumn) {
      const previous = sort();
      setSort(
        previous?.field !== field
          ? { field, descending: false }
          : previous.descending
            ? undefined
            : { field, descending: true },
      );
    },
    moveColumn(field: string, before?: string) {
      setOrder((old) => reorderObjects(old, field, before));
    },
    moveRow(reference: string, before?: string) {
      if (!editor.writable()) return;
      const visible = rows().map((row) => row.reference);
      setSort(undefined);
      editor.reorder(reorderObjects(visible, reference, before));
    },
  };
}
