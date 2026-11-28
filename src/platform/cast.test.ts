import { expect, it } from "vitest";
import { castPresentation } from "./cast";
it.each([
  [false, "Win32", "Chrome/130", 0, undefined],
  [false, "Linux x86_64", "Chrome/130", 0, undefined],
  [true, "MacIntel", "Macintosh Safari", 0, "screen"],
  [false, "MacIntel", "Macintosh Safari", 0, undefined],
  [false, "Win32", "Chrome/130 Edg/130", 0, undefined],
  [false, "Linux armv8l", "Android Chrome/130 Mobile", 5, undefined],
  [false, "MacIntel", "Macintosh Chrome/130", 5, undefined],
] as const)(
  "selects the available presentation on %s %s %s",
  (native, platform, userAgent, maxTouchPoints, expected) => {
    expect(castPresentation(native, { platform, userAgent, maxTouchPoints })).toBe(expected);
  },
);
