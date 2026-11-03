import { expect, it } from "vitest";
import { createDustField } from "../../packages/ui/dust-field";
it("retains a bounded full-viewport field with near/far sizes and audio-driven changes", () => {
  const field = createDustField(),
    first = field.update(900, 500, 0, [0, 0, 0, 0]);
  const saved = first.map((p) => ({ ...p }));
  expect(first).toHaveLength(1600);
  expect(Math.min(...first.map((p) => p.radius))).toBeLessThan(1);
  expect(Math.max(...first.map((p) => p.radius))).toBeGreaterThan(4);
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const)
    expect(
      first.some(
        (p) => p.x > x * 450 && p.x < (x + 1) * 450 && p.y > y * 250 && p.y < (y + 1) * 250,
      ),
    ).toBe(true);
  expect(field.update(900, 500, 2, [1, 0.5, 0, 0.7])).toBe(first);
  expect(first).not.toEqual(saved);
  expect(first.every((p) => Object.values(p).every(Number.isFinite))).toBe(true);
});
