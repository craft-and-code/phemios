import { expect, it } from "vitest";
import { airPlayRoute } from "./airplay";

it.each([
  ["iPhone", "iPhone"],
  ["iPad", "iPad"],
  ["MacIntel", "Macintosh"],
])("offers Control Centre on Apple Web (%s)", (platform, userAgent) => {
  expect(airPlayRoute(["web_session_read"], { platform, userAgent })).toBe("control-center");
});

it.each([
  ["Win32", "Windows"],
  ["Linux aarch64", "Android"],
  ["Linux x86_64", "CrOS"],
])("hides AirPlay on %s even when the browser supports media routing", (platform, userAgent) => {
  expect(airPlayRoute(["web_session_read"], { platform, userAgent })).toBeUndefined();
  expect(airPlayRoute(["native_session_read"], { platform, userAgent })).toBeUndefined();
});

it("opens Mac settings only through the declared native capability", () => {
  const browser = { platform: "MacIntel", userAgent: "Macintosh" };
  expect(airPlayRoute(["macos_airplay_v1"], browser)).toBe("coreaudio");
  expect(airPlayRoute(undefined, browser)).toBeUndefined();
});

it("uses the native presentation picker before the legacy settings route", () => {
  expect(
    airPlayRoute(["macos_presentation_v1", "macos_airplay_v1"], {
      platform: "MacIntel",
      userAgent: "Macintosh",
    }),
  ).toBe("presentation");
});
