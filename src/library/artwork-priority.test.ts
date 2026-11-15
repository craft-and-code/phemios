import { expect, it, vi } from "vitest";
import { nextArtworkPriority } from "./artwork-priority";

it("promotes newly visible artwork after the in-flight item without reordering background work", () => {
  const rows = ["logo", "other-cover", "home-cover", "portrait", "other-logo"];
  const pending = new Map(rows.map((id) => [id, id]));
  const background = pending.keys();
  const visible = new Set(["logo", "portrait", "home-cover"]);
  const resident = new Set(["portrait"]);
  const eligible = (id: string) => !resident.has(id);
  const seen = [background.next().value!];
  pending.delete(seen[0]!);
  while (pending.size) {
    const id = nextArtworkPriority(pending, visible, eligible) ?? background.next().value!;
    pending.delete(id);
    seen.push(id);
  }
  expect(seen).toEqual(["logo", "home-cover", "other-cover", "portrait", "other-logo"]);
});

it("checks priority identities without visiting unrelated queued artwork", () => {
  const pending = new Map(Array.from({ length: 10_000 }, (_, i) => [String(i), i]));
  const eligible = vi.fn(() => false);
  expect(nextArtworkPriority(pending, ["absent", "9999"], eligible)).toBeUndefined();
  expect(eligible.mock.calls).toHaveLength(1);
});
