export type RailBound = 0 | 1;
export type ActiveRailBound = RailBound | "both" | undefined;
export type LabelGeometry = readonly [readonly [number, number], readonly [number, number]];

/** Keep the moving label; reveal the anchor only when measured text leaves an eight-pixel gap. */
export function rangeLabelEdges(
  active: ActiveRailBound,
  paired: boolean,
  collapsed: boolean,
  geometry: LabelGeometry | undefined,
): readonly RailBound[] {
  if (active === undefined) return [];
  const primary = active === "both" ? 1 : active;
  const measured = geometry?.every(
    ([left, right]) => Number.isFinite(left) && Number.isFinite(right) && right > left,
  );
  if (paired && !collapsed && measured && geometry![0][1] + 8 <= geometry![1][0]) return [0, 1];
  return [primary];
}
