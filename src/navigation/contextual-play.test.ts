import { expect, it } from "vitest";
import {
  contextualReference,
  repeatDisabled,
  footerTransport,
  isQueueWorkspace,
} from "./contextual-play";
it("prefers the detail target, then the front cover, then the first enabled visible result", () => {
  const rows = [
    { reference: "track:first", disabled: false, central: false, visible: true },
    { reference: "album:front", disabled: false, central: true, visible: true },
  ];
  expect(contextualReference("album:detail", rows)).toBe("album:detail");
  expect(contextualReference("", rows)).toBe("album:front");
  expect(contextualReference("", [{ ...rows[1]!, disabled: true }, rows[0]!])).toBe("track:first");
  expect(contextualReference("", [{ ...rows[0]!, visible: false }])).toBe("");
});
it("repeat is unavailable until audio is actually active", () => {
  for (const status of ["idle", "connecting", "ended", "error"])
    expect(repeatDisabled(status, false, true, false)).toBe(true);
  for (const status of ["playing", "paused"])
    expect(repeatDisabled(status, false, true, false)).toBe(false);
  expect(repeatDisabled("playing", true, true, false)).toBe(true);
  expect(repeatDisabled("playing", false, true, true)).toBe(true);
});

it("keeps external footer metadata unchanged when entering or leaving the queue workspace", () => {
  expect(footerTransport({ queueView: true, queued: true, podcast: true, radio: true })).toBe(
    "podcast",
  );
  expect(footerTransport({ queueView: true, queued: true, podcast: false, radio: true })).toBe(
    "radio",
  );
  expect(footerTransport({ queueView: true, queued: false, podcast: true, radio: true })).toBe(
    "podcast",
  );
  expect(footerTransport({ queueView: true, queued: false, podcast: false, radio: true })).toBe(
    "radio",
  );
  expect(footerTransport({ queueView: false, queued: true, podcast: true, radio: true })).toBe(
    "podcast",
  );
  expect(footerTransport({ queueView: false, queued: true, podcast: false, radio: true })).toBe(
    "radio",
  );
  expect(footerTransport({ queueView: false, queued: true, podcast: false, radio: false })).toBe(
    "catalog",
  );
});

it("identifies the queue workspace independently of an opened detail", () => {
  expect(isQueueWorkspace({ kind: "section", section: "playlists" })).toBe(true);
  expect(isQueueWorkspace({ kind: "album", reference: "release:one" })).toBe(false);
  expect(isQueueWorkspace({ kind: "track", reference: "track:one" })).toBe(false);
  expect(isQueueWorkspace({ kind: "section", section: "playback" })).toBe(false);
});

it("footer source follows the actual external programme independently of route", () => {
  const route = { kind: "section" as const, section: "settings" as const };
  expect(isQueueWorkspace(route)).toBe(false);
  expect(footerTransport({ queueView: true, queued: true, radio: true, podcast: true })).toBe(
    "podcast",
  );
  expect(footerTransport({ queueView: true, queued: false, radio: true, podcast: false })).toBe(
    "radio",
  );
});
