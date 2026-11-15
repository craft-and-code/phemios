import { expect, it } from "vitest";
import { applicationFaultLocation } from "./diagnostic-location";

const page = "http://localhost:1420/#/tracks";

it.each([
  "handleError@http://localhost:1420/node_modules/.vite/deps/solid-js.js?v=x:980:23\nselect@http://localhost:1420/src/views/TrackPage.tsx?t=1:82:11",
  "TypeError: private message\n    at handleError (http://localhost:1420/node_modules/.vite/deps/solid-js.js:980:23)\n    at http://localhost:1420/src/views/TrackPage.tsx:82:11",
])("retains only the first application source location from a relayed fault", (stack) => {
  expect(applicationFaultLocation(stack, page)).toEqual({
    file: "TrackPage.tsx",
    line: 82,
    column: 11,
  });
});

it("accepts a packaged Tauri asset of the same origin", () => {
  expect(
    applicationFaultLocation(
      "read@tauri://localhost/assets/index-D5XBZx83.js:9:151",
      "tauri://localhost/#/home",
    ),
  ).toEqual({ file: "index-D5XBZx83.js", line: 9, column: 151 });
});

it("ignores external URLs, runtime files, and text without a stack location", () => {
  expect(
    applicationFaultLocation(
      [
        "TypeError: http://localhost:1420/src/PrivateData.tsx:4:7",
        "trigger@http://localhost:1420/node_modules/.vite/deps/solid-js.js:9:11",
        "    at select (http://other.invalid/src/Sensitive.tsx:1:2)",
        "    at http://localhost:1420/Library/LocalFile.js:51:12",
      ].join("\n"),
      page,
    ),
  ).toBeUndefined();
});
