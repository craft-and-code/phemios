import { expect, it } from "vitest";
import { PointDrag } from "../../packages/ui/equalizer-geometry";
it("a vertical drag of a clipped point leaves its frequency untouched", () => {
  const drag = new PointDrag({ x: 1, y: 0.25, move_x: true, move_y: true }, { x: 1.002, y: 0.26 });
  expect(drag.position({ x: 1.002, y: 0.46 })).toEqual({ y: 0.45 });
});
it("horizontal drags leave gain untouched and keep unbounded plot input for the SDK", () => {
  const drag = new PointDrag({ x: 0.5, y: 0.25, move_x: true, move_y: true }, { x: 0.51, y: 0.26 });
  expect(drag.position({ x: 1.25, y: 0.26 })).toEqual({ x: 1.24 });
});
it("an axis that returns to its starting coordinate restores its original control", () => {
  const drag = new PointDrag({ x: 0.5, y: 0.25, move_x: true, move_y: true }, { x: 0.5, y: 0.25 });
  expect(drag.position({ x: 0.75, y: 0.5 })).toEqual({ x: 0.75, y: 0.5 });
  expect(drag.position({ x: 0.5, y: 0.5 })).toEqual({ x: 0.5, y: 0.5 });
});
it("motion along fixed axes produces no parameter edit", () => {
  const drag = new PointDrag({ x: 0.5, y: 0.25, move_x: false, move_y: true }, { x: 0.5, y: 0.25 });
  expect(drag.position({ x: 0.75, y: 0.25 })).toEqual({});
});
