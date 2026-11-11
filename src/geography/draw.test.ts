import { afterEach, expect, it, vi } from "vitest";
import { drawGlobe } from "./draw";
import { recordingCanvas } from "./draw-test-fixtures";
import type { Country } from "./projection";

afterEach(() => vi.unstubAllGlobals());

it("closes a country across the horizon along the limb instead of a straight chord", () => {
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  const country: Country = {
    code: "XX",
    name: "Horizon",
    polygons: [
      [
        [
          [60, -30],
          [140, -30],
          [140, 30],
          [60, 30],
          [60, -30],
        ],
      ],
    ],
  };
  const { canvas, fills } = recordingCanvas();
  drawGlobe(canvas, [country], [0, 0], 1, new Set(), new Set());
  expect(fills[0]?.some(([x, y]) => x > 91.8 && Math.abs(y - 50) < 3)).toBe(true);
  expect(fills.flat().every(([x, y]) => Math.hypot(x - 50, y - 50) < 42.01)).toBe(true);
});

it("retains the drawing buffer during rotation instead of reallocating every frame", () => {
  vi.stubGlobal("window", { devicePixelRatio: 1.5 });
  const { canvas } = recordingCanvas();
  let writes = 0;
  for (const key of ["width", "height"] as const) {
    let size = 0;
    Object.defineProperty(canvas, key, {
      get: () => size,
      set: (value) => {
        writes++;
        size = value;
      },
    });
  }
  drawGlobe(canvas, [], [0, 0], 1, new Set(), new Set());
  drawGlobe(canvas, [], [10, 0], 1, new Set(), new Set());
  expect(writes).toBe(2);
});

it("masks the back of the orbit with the globe and keeps only its front half above it", () => {
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  const { canvas, operations } = recordingCanvas();
  drawGlobe(canvas, [], [0, 0], 1, new Set(), new Set());
  const orbit = operations.filter((row) => row.kind === "ellipse");
  expect(orbit).toHaveLength(2);
  const ocean = operations.findIndex(
    (row, index) => row.kind === "fillRect" && index > operations.indexOf(orbit[0]!),
  );
  expect(ocean).toBeGreaterThan(operations.indexOf(orbit[0]!));
  expect(ocean).toBeLessThan(operations.indexOf(orbit[1]!));
  expect(orbit[1]!.values.slice(-2)).toEqual([0, Math.PI]);
});
it("moves a bounded stable star field with rotation before the opaque globe is drawn", () => {
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  const a = recordingCanvas(),
    b = recordingCanvas(),
    same = recordingCanvas();
  drawGlobe(a.canvas, [], [0, 0], 1, new Set(), new Set());
  drawGlobe(b.canvas, [], [20, 10], 1, new Set(), new Set());
  drawGlobe(same.canvas, [], [0, 0], 1, new Set(), new Set());
  const stars = (ops: typeof a.operations) =>
    ops.filter((row) => row.kind === "fillRect" && row.values[2]! < 3);
  expect(stars(a.operations).length).toBeGreaterThan(20);
  expect(stars(a.operations).length).toBeLessThanOrEqual(160);
  expect(stars(a.operations)).toEqual(stars(same.operations));
  expect(stars(a.operations)).not.toEqual(stars(b.operations));
  expect(a.operations.indexOf(stars(a.operations).at(-1)!)).toBeLessThan(
    a.operations.findIndex((row) => row.kind === "ellipse"),
  );
});
