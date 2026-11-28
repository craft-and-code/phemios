import { expect, it } from "vitest";
import { airPlayRoute } from "./airplay";

it.each([undefined, [], ["web_session_read"], ["native_session_read"]])(
  "does not expose AirPlay without a declared native output capability (%s)",
  (capabilities) => expect(airPlayRoute(capabilities)).toBeUndefined(),
);

it("opens Mac settings only through the declared native capability", () => {
  expect(airPlayRoute(["macos_airplay_v1"])).toBe("coreaudio");
  expect(airPlayRoute(undefined)).toBeUndefined();
});

it("uses the native presentation picker before the legacy settings route", () => {
  expect(airPlayRoute(["macos_presentation_v1", "macos_airplay_v1"])).toBe("presentation");
});
