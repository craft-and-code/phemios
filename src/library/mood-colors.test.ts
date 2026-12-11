import { expect, it } from "vitest";
import { moodColorsKey } from "./account-preference-keys";
import { moodInk, parseMoodColors } from "./mood-colors";
import { parseAccountSettings } from "./saved-settings";

it("preserves default tints and accepts optional account colours by opaque rule ID", () => {
  expect(moodInk("energy")).toBe("var(--caution)");
  expect(moodInk("calm")).toBe("var(--success)");
  expect(moodInk("focus")).toBe("#bba8e9");
  expect(moodInk("custom:example")).toBe("var(--muted)");
  expect(parseAccountSettings({ values: {} })).toEqual({});
  expect(
    parseAccountSettings({
      values: { [moodColorsKey]: { energy: "#AABBCC", "custom:Après": "#854494" } },
    }),
  ).toEqual({ [moodColorsKey]: { energy: "#aabbcc", "custom:Après": "#854494" } });
  expect(parseMoodColors(JSON.parse('{"__proto__":"#001122"}')).get("__proto__")).toBe("#001122");
});

it("refuses arbitrary CSS and invalid or oversized colour preferences", () => {
  for (const value of [
    { energy: "var(--accent)" },
    { energy: "#fff" },
    { energy: null },
    { ["é".repeat(65)]: "#ff0000" },
    Object.fromEntries(Array.from({ length: 42 }, (_, index) => [`mood${index}`, "#ff0000"])),
  ])
    expect(() => parseMoodColors(value)).toThrow();
});
