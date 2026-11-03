import { reorderObjects } from "../../library/object-list";
import type { HomeWidgetId, HomeWidgetLayout } from "./types";
/** Moving a presentation slot preserves hidden entries and every host-owned visibility bit. */
export function reorderHomeWidgets(
  layout: readonly HomeWidgetLayout[],
  from: HomeWidgetId,
  before?: HomeWidgetId,
): HomeWidgetLayout[] {
  const index = new Map(layout.map((row) => [row.id, row]));
  return reorderObjects(
    layout.map((row) => row.id),
    from,
    before,
  ).map((id) => index.get(id as HomeWidgetId)!);
}
/** Keyboard buttons move among visible cards without discarding hidden preferences. */
export function stepHomeWidget(
  layout: readonly HomeWidgetLayout[],
  id: HomeWidgetId,
  direction: -1 | 1,
  includeHidden = false,
): HomeWidgetLayout[] {
  const visible = layout.filter((row) => includeHidden || row.visible),
    position = visible.findIndex((row) => row.id === id),
    target = visible[position + direction];
  if (position < 0 || !target) return [...layout];
  return reorderHomeWidgets(layout, id, direction < 0 ? target.id : visible[position + 2]?.id);
}
