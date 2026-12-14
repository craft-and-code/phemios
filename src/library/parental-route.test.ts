import { expect, it, vi } from "vitest";
import type { Route } from "../navigation/routes";
import { parentalPageScope, parentalRouteAllowed } from "./parental-route";

it("keeps a collection draft mounted when only the other library's policy changes", () => {
  const policies = { local: "local", server: "server" };
  const scope = (source?: keyof typeof policies) =>
    source ? policies[source] : JSON.stringify(policies);
  for (const collectionCreation of ["workshop", "classic"] as const) {
    const route: Route = { kind: "section", section: "collections", collectionCreation };
    const before = parentalPageScope(route, () => "local", scope);
    policies.server += "-changed";
    expect(parentalPageScope(route, () => "local", scope)).toBe(before);
    expect(parentalPageScope(route, () => "server", scope)).not.toBe(before);
    policies.local += "-changed";
    expect(parentalPageScope(route, () => "local", scope)).not.toBe(before);
  }
});
it("prevents detail resources from restarting while that source's policy is unavailable", () => {
  const available = vi.fn((source?: string) => source === "local");
  for (const kind of ["artist", "album", "track", "label"] as const) {
    expect(
      parentalRouteAllowed({ kind, reference: "track:@phemios/server/example" }, available),
    ).toBe(false);
    expect(
      parentalRouteAllowed({ kind, reference: "track:@phemios/local/example" }, available),
    ).toBe(true);
  }
});
it("keeps recovery settings accessible while blocking account views until admission recovers", () => {
  const available = vi.fn(() => false);
  expect(parentalRouteAllowed({ kind: "section", section: "settings" }, available)).toBe(true);
  expect(available).not.toHaveBeenCalled();
  expect(parentalRouteAllowed({ kind: "section", section: "tags" }, available)).toBe(false);
  expect(parentalRouteAllowed({ kind: "section", section: "playlists" }, () => true)).toBe(true);
});

it("refuses direct links to hidden menus while permitting catalogue detail links", () => {
  const allowed = (section: string) => !["radio", "streaming", "collections"].includes(section);
  for (const section of ["radio", "streaming", "collections"] as const) {
    expect(parentalRouteAllowed({ kind: "section", section }, () => true, allowed)).toBe(false);
  }
  expect(
    parentalRouteAllowed(
      { kind: "section", section: "settings" },
      () => true,
      () => false,
    ),
  ).toBe(true);
  expect(
    parentalRouteAllowed({ kind: "album", reference: "release:visible" }, () => true, allowed),
  ).toBe(true);
});

it("keeps anonymous Home reachable for sign-in without admitting private views or failed account policies", () => {
  const available = () => false;
  expect(
    parentalRouteAllowed({ kind: "section", section: "home" }, available, () => true, true),
  ).toBe(true);
  expect(
    parentalRouteAllowed({ kind: "section", section: "tags" }, available, () => true, true),
  ).toBe(false);
  expect(
    parentalRouteAllowed(
      { kind: "album", reference: "release:private" },
      available,
      () => true,
      true,
    ),
  ).toBe(false);
  expect(parentalRouteAllowed({ kind: "section", section: "home" }, available)).toBe(false);
  expect(
    parentalRouteAllowed(
      { kind: "section", section: "home" },
      () => true,
      () => false,
    ),
  ).toBe(false);
});
