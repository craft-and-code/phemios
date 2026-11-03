import type { HomeWidgetId } from "./types";
import type { ListInsertion } from "../list-insertion";
export interface HomeInsertion extends ListInsertion<HomeWidgetId> {
  guide: { left: number; top: number; width: number; height: number };
}
/** Resolve both grid axes once: the release destination and the gap marker always agree. */
export function homeInsertion(
  list: HTMLElement,
  items: readonly HomeWidgetId[],
  hit: Element | null,
  x: number,
  y: number,
): HomeInsertion | undefined {
  if (!hit || !list.contains(hit) || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const bounds = list.getBoundingClientRect();
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
  const rows = Array.from(list.children).filter((row) =>
    items.includes(row.getAttribute("data-home-widget") as HomeWidgetId),
  );
  if (!rows.length) return;
  const boxes = rows.map((row) => row.getBoundingClientRect());
  const hovered = hit.closest<HTMLElement>("li[data-home-widget]");
  if (hovered && (hovered.parentElement !== list || !rows.includes(hovered))) return;
  const distance = (box: DOMRect) =>
    Math.max(box.left - x, 0, x - box.right) ** 2 + Math.max(box.top - y, 0, y - box.bottom) ** 2;
  const at = hovered
    ? rows.indexOf(hovered)
    : boxes.reduce((best, box, i) => (distance(box) < distance(boxes[best]!) ? i : best), 0);
  const box = boxes[at]!;
  const band = boxes
    .map((other, i) => ({ other, i }))
    .filter(({ other }) => Math.abs(other.top - box.top) < 1);
  const wide = band.length > 1;
  let beforeIndex: number;
  let horizontal: boolean;
  if (wide && (y < box.top + 28 || y > box.bottom - 28)) {
    beforeIndex = y < box.top + 28 ? band[0]!.i : band.at(-1)!.i + 1;
    horizontal = true;
  } else {
    beforeIndex =
      at + (wide ? Number(x >= box.left + box.width / 2) : Number(y >= box.top + box.height / 2));
    const previous = boxes[beforeIndex - 1],
      next = boxes[beforeIndex];
    horizontal = !wide || (!!previous && !!next && Math.abs(previous.top - next.top) >= 1);
  }
  const next = boxes[beforeIndex],
    previous = boxes[beforeIndex - 1];
  const edgeBox = next ?? previous!;
  const top = next
    ? previous && previous.bottom <= next.top
      ? (previous.bottom + next.top) / 2
      : next.top
    : previous!.bottom;
  const left = next
    ? previous && Math.abs(previous.top - next.top) < 1
      ? (previous.right + next.left) / 2
      : next.left
    : previous!.right;
  const guide = horizontal
    ? { left: 0, top: top - bounds.top - 1.5, width: bounds.width, height: 3 }
    : {
        left: left - bounds.left - 1.5,
        top: edgeBox.top - bounds.top,
        width: 3,
        height: edgeBox.height,
      };
  const before = items[beforeIndex];
  return { row: before ?? items.at(-1), edge: before ? "before" : "after", before, guide };
}
