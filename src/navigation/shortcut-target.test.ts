import { expect, it } from "vitest";
import { shortcutForTarget, shortcutTargetIsEditing } from "./shortcut-target";
import { defaultShortcuts, shortcutAction } from "./shortcuts-policy";
const key = {
  code: "Space",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
};
// Model a nested SVG/text target's closest interactive ancestor, not element order.
const target = (kind: string): Pick<Element, "closest"> => ({
  closest: (selectors: string) => {
    const choices = selectors.split(",").map((s) => s.trim());
    return choices.includes(kind) || (kind.startsWith("input[") && choices.includes("input"))
      ? ({} as Element)
      : null;
  },
});
it.each(["button", "a", "summary", "[role=button]", "input[type=range]"])(
  "leaves Space to the focused %s instead of toggling another playback target",
  (kind) =>
    expect(
      shortcutAction(key, defaultShortcuts, shortcutTargetIsEditing(key, target(kind))),
    ).toBeUndefined(),
);
it.each(["textarea", "select", "[contenteditable]", "dialog[open]"])(
  "keeps editing and dialog %s isolated from global transport",
  (kind) =>
    expect(
      shortcutAction(key, defaultShortcuts, shortcutTargetIsEditing(key, target(kind))),
    ).toBeUndefined(),
);
it("retains global Space outside controls and modified shortcuts on ordinary buttons", () => {
  expect(shortcutAction(key, defaultShortcuts, shortcutTargetIsEditing(key, null))).toBe("toggle");
  const search = { ...key, code: "KeyF", metaKey: true };
  expect(
    shortcutAction(search, defaultShortcuts, shortcutTargetIsEditing(search, target("button"))),
  ).toBe("search");
});

it("lets the configured modified search leave another field while protecting normal typing and dialogs", () => {
  const search = { ...key, code: "KeyF", metaKey: true };
  expect(shortcutForTarget(search, defaultShortcuts, target("input"))).toBe("search");
  expect(shortcutForTarget(search, defaultShortcuts, target("dialog[open]"))).toBeUndefined();
  expect(
    shortcutForTarget({ ...search, isComposing: true }, defaultShortcuts, target("input")),
  ).toBeUndefined();

  const custom = { ...defaultShortcuts, search: "Mod+KeyK" };
  const rebind = { ...key, code: "KeyK", ctrlKey: true };
  expect(shortcutForTarget(rebind, custom, target("input"))).toBe("search");
  expect(shortcutForTarget(search, custom, target("input"))).toBeUndefined();
  expect(
    shortcutForTarget({ ...key, code: "KeyK" }, { ...custom, search: "KeyK" }, target("input")),
  ).toBeUndefined();
});
