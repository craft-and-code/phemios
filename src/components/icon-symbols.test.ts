import { expect, it } from "vitest";
import { iconNames, resolveIcon } from "./icon-symbols";
import Radio from "lucide-solid/icons/radio";
import MicSignal from "lucide-solid/icons/mic-signal";
import RadioTower from "lucide-solid/icons/radio-tower";

it("resolves the complete saved/navigation vocabulary while retaining neutral unknown symbols", () => {
  for (const name of iconNames) expect(typeof resolveIcon(name)).toBe("function");
  for (const name of ["", "unknown-old-menu", "toString", "__proto__"])
    expect(resolveIcon(name)).toBe(resolveIcon("list"));
});
it("keeps opposite transport actions and confirmed synchronized lyrics visually distinct", () => {
  for (const [a, b] of [
    ["play", "pause"],
    ["grid", "list"],
    ["grid", "cover-flow"],
    ["previous", "next"],
    ["volume", "muted"],
    ["lyrics", "lyrics-timed"],
    ["eye", "eye-off"],
    ["streaming", "globe"],
    ["streaming", "radio"],
    ["streaming", "list"],
  ] as const)
    expect(resolveIcon(a)).not.toBe(resolveIcon(b));
});

it("shares the requested Radio, Podcasts and Streaming glyphs across every caller", () => {
  expect(resolveIcon("radio")).toBe(RadioTower);
  expect(resolveIcon("podcast")).toBe(MicSignal);
  expect(resolveIcon("streaming")).toBe(Radio);
});

it("uses a plain minus for removing listen-later items instead of an alarm glyph", () => {
  expect(resolveIcon("listen-later-remove")).toBe(resolveIcon("minus"));
});

it("uses the same selection symbols as the companion tag editor", async () => {
  const { default: checked } = await import("lucide-solid/icons/square-check-big");
  const { default: empty } = await import("lucide-solid/icons/square");
  const { default: invert } = await import("lucide-solid/icons/arrow-left-right");
  expect(resolveIcon("select-all")).toBe(checked);
  expect(resolveIcon("select-none")).toBe(empty);
  expect(resolveIcon("select-invert")).toBe(invert);
});
