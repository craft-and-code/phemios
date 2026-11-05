import { expect, it } from "vitest";
import { pointerCoverTilt, audioCoverScale } from "./cover-tilt";
it("centres the cover and bounds decorative rotation even outside its rectangle", () => {
  expect(pointerCoverTilt(50, 50, 100, 100)).toEqual({ x: -0, y: 0 });
  expect(pointerCoverTilt(200, -50, 100, 100)).toEqual({ x: 12, y: 12 });
  expect(pointerCoverTilt(1, 1, 0, 0)).toEqual({ x: 0, y: 0 });
});

it("keeps audio scaling subtle, linked to RMS only and absent without active measurements", () => {
  expect(audioCoverScale([0, 1, 0, 1], true)).toBe(1);
  expect(audioCoverScale([1, 0, 1, 0], true)).toBe(1.06);
  expect(audioCoverScale([0.25, 1, 0.25, 1], true)).toBe(1.03);
  expect(audioCoverScale([1, 1, 1, 1], false)).toBe(1);
  expect(audioCoverScale([NaN, 1, Infinity, 1], true)).toBe(1);
});
