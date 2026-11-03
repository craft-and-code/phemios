export const windowPlacementKey = "phemios.window.v1";
/** Positions are physical desktop pixels; content dimensions are logical pixels. */
export interface WindowPlacement {
  version: 1;
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}
export function parseWindowPlacement(raw: unknown): WindowPlacement {
  const p = raw as WindowPlacement;
  if (
    !p ||
    typeof p !== "object" ||
    Object.keys(p).length !== 6 ||
    p.version !== 1 ||
    ![p.x, p.y].every((n) => Number.isInteger(n) && Math.abs(n) <= 100000) ||
    !Number.isInteger(p.width) ||
    p.width < 760 ||
    p.width > 16384 ||
    !Number.isInteger(p.height) ||
    p.height < 550 ||
    p.height > 16384 ||
    typeof p.maximized !== "boolean"
  )
    throw Error("Position de fenêtre invalide.");
  return p;
}
