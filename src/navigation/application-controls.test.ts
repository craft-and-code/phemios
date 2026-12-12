import { expect, it } from "vitest";
import { createRoot } from "solid-js";
import { createApplicationControls } from "../library/application-controls";
import { installNavigationApplicationControls } from "./application-controls";
import { parseRoute } from "./routes";
import type { Filters } from "../library/types";
import type { CatalogPresentation } from "./catalog-presentation";
function setup() {
  let route = parseRoute("#/albums"),
    filters: Filters = {
      mode: "both",
      years: [1950, 2030],
      alphabet: [0, 25],
      includeUnknownYear: true,
      query: "",
    },
    display: CatalogPresentation = "grid",
    date = false,
    reverse = false,
    dispose!: () => void;
  const controls = createRoot((cleanup) => {
    dispose = cleanup;
    const controls = createApplicationControls();
    installNavigationApplicationControls({
      controls,
      route: () => route,
      navigate: (hash) => {
        route = parseRoute(hash);
      },
      allowed: (section) => section !== "radio",
      hasFilters: () => true,
      filters: () => filters,
      setFilters: (value) => {
        filters = value;
      },
      years: () => [1950, 2030],
      presentation: () => display,
      selectPresentation: (value) => {
        display = value;
      },
      coverFlow: () => true,
      dateSortAvailable: () => true,
      dateSort: () => date,
      setDateSort: (value) => {
        date = value;
      },
      reverse: () => reverse,
      setReverse: (value) => {
        reverse = value;
      },
    });
    return controls;
  });
  const admission = {
    source: "local" as const,
    owner: {
      server: "https://music.example",
      account: { id: "one", username: "One", role: "user" as const },
    },
    current: () => true,
  };
  return { controls, admission, dispose, route: () => route, filters: () => filters };
}
it("navigates internal views and refuses an external or parentally hidden destination", async () => {
  const test = setup();
  await test.controls.execute({ type: "navigate", route: "#/home" }, test.admission);
  expect(test.route()).toEqual({ kind: "section", section: "home" });
  await expect(
    test.controls.execute({ type: "navigate", route: "https://example.org" }, test.admission),
  ).rejects.toThrow("Invalid");
  await expect(
    test.controls.execute({ type: "navigate", route: "#/radio" }, test.admission),
  ).rejects.toThrow("unavailable");
  expect(test.route()).toEqual({ kind: "section", section: "home" });
  test.dispose();
});
it("opens catalogue references in the admitted source and preserves detail parameters", async () => {
  const test = setup();
  const navigate = (route: string) =>
    test.controls.execute({ type: "navigate", route }, test.admission);
  try {
    await navigate("#/artist/artist%3Aone");
    expect(test.route()).toEqual({ kind: "artist", reference: "artist:@phemios/local/one" });
    await navigate("#/album/release%3Aone?contribute=1");
    expect(test.route()).toEqual({
      kind: "album",
      reference: "release:@phemios/local/one",
      contribute: true,
    });
    await navigate("#/recording/recording%3Aone?track=track%3Aone");
    expect(test.route()).toEqual({
      kind: "recording",
      reference: "recording:@phemios/local/one",
      trackReference: "track:@phemios/local/one",
    });
    await navigate("#/relations?ref=artist%3Aone");
    expect(test.route()).toMatchObject({ relationReference: "artist:@phemios/local/one" });
    await navigate("#/track/track%3Acd%2F0000000000000000%2F1");
    expect(test.route()).toMatchObject({ reference: "track:cd/0000000000000000/1" });
    const retained = test.route();
    await expect(navigate("#/album/release%3A%40phemios%2Fserver%2Fone")).rejects.toThrow();
    expect(test.route()).toBe(retained);
  } finally {
    test.dispose();
  }
});
it("opens collection search results only in the source admitted by MCP", async () => {
  const test = setup();
  const id = `collection-${"a".repeat(64)}`;
  const route = (source: "local" | "server") => `#/collections?source=${source}&id=${id}`;
  try {
    await test.controls.execute({ type: "navigate", route: route("local") }, test.admission);
    expect(test.route()).toMatchObject({ targetCollection: id, targetSource: "local" });
    const retained = test.route();
    await expect(
      test.controls.execute({ type: "navigate", route: route("server") }, test.admission),
    ).rejects.toThrow("Origines incompatibles");
    expect(test.route()).toBe(retained);
  } finally {
    test.dispose();
  }
});
it("updates filters and display through their shared controls and validates before publishing", async () => {
  const test = setup();
  await test.controls.execute(
    {
      type: "filters",
      values: {
        query: "Example",
        year: 1994,
        genre: "Jazz",
        display: "cover-flow",
        reverse: true,
        sort: "date",
      },
    },
    test.admission,
  );
  expect(test.filters()).toMatchObject({
    query: "Example",
    years: [1994, 1994],
    genre: "Jazz",
    includeUnknownYear: false,
  });
  await expect(
    test.controls.execute(
      { type: "filters", values: { query: "Should not change", display: "unsupported" } },
      test.admission,
    ),
  ).rejects.toThrow("display");
  expect(test.filters().query).toBe("Example");
  await test.controls.execute({ type: "filters", values: { year: 0 } }, test.admission);
  expect(test.filters()).toMatchObject({ years: [1950, 2030], includeUnknownYear: true });
  test.dispose();
});

it.each(["display", "sort"] as const)(
  "refuses an empty %s before changing any filter",
  async (field) => {
    const test = setup();
    try {
      const original = test.filters();
      await expect(
        test.controls.execute(
          { type: "filters", values: { query: "Uncommitted", [field]: "" } },
          test.admission,
        ),
      ).rejects.toThrow();
      expect(test.filters()).toBe(original);
    } finally {
      test.dispose();
    }
  },
);
