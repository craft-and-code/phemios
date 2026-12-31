import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createScopedFilters, activeFilters, clearFilter } from "./scoped-filters";
import type { Section } from "./routes";
it("isolates browse selections and preserves them on return, with hidden country rails", () => {
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("genres");
    const filters = createScopedFilters(section, () => [1980, 2025]);
    filters.set({ ...filters.value(), genres: ["Metal"], years: [2000, 2010], query: "live" });
    setSection("albums");
    expect(filters.value().query).toBe("");
    expect(filters.value().genres).toBeUndefined();
    expect(filters.value().years).toEqual([1980, 2025]);
    setSection("countries");
    expect(filters.value().mode).toBe("none");
    setSection("genres");
    expect(filters.value().query).toBe("live");
    expect(filters.value().genres).toEqual(["Metal"]);
    filters.select("albums", { years: [2016, 2016], includeUnknownYear: false });
    setSection("albums");
    expect(filters.value().years).toEqual([2016, 2016]);
    dispose();
  });
});
it("shows every restricting criterion and removes one without discarding the others", () => {
  const value = {
    mode: "both" as const,
    years: [2000, 2010] as const,
    alphabet: [1, 3] as const,
    includeUnknownYear: false,
    query: "live",
    countries: ["FR"],
    genres: ["Metal"],
  };
  const rows = activeFilters(value, [1980, 2025]);
  expect(rows.map((row) => row.key)).toEqual([
    "query",
    "years",
    "unknown",
    "alphabet",
    "country:FR",
    "genre:Metal",
  ]);
  expect(clearFilter(value, "country:FR", [1980, 2025]).genres).toEqual(["Metal"]);
  expect(clearFilter(value, "years", [1980, 2025]).years).toEqual([1980, 2025]);
  expect(activeFilters({ ...value, mode: "none" }, [1980, 2025]).map((r) => r.key)).not.toContain(
    "years",
  );
});
it("starts Artists with both rails hidden while retaining explicit choices on return", () => {
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("artists");
    const filters = createScopedFilters(section, () => [1980, 2025]);
    expect(filters.value().mode).toBe("none");
    filters.set({ ...filters.value(), mode: "years" });
    setSection("albums");
    expect(filters.value().mode).toBe("none");
    setSection("artists");
    expect(filters.value().mode).toBe("years");
    dispose();
  });
});

it("keeps the recent-only flag inside Albums and clears it independently of other criteria", () => {
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("albums");
    const filters = createScopedFilters(section, () => [1980, 2026]);
    filters.set({ ...filters.value(), recentOnly: true, query: "live" });
    expect(activeFilters(filters.value(), [1980, 2026]).map((row) => row.key)).toEqual([
      "recent",
      "query",
    ]);
    setSection("artists");
    expect(filters.value().recentOnly).toBeUndefined();
    setSection("albums");
    expect(filters.value().recentOnly).toBe(true);
    expect(clearFilter(filters.value(), "recent", [1980, 2026])).toMatchObject({
      recentOnly: false,
      query: "live",
    });
    dispose();
  });
});

it("starts Albums without rails and keeps an explicit year selection visible", () => {
  createRoot((dispose) => {
    const filters = createScopedFilters(
      () => "albums",
      () => [1970, 2026],
    );
    expect(filters.value().mode).toBe("none");
    filters.select("albums", { mode: "years", years: [2016, 2016] });
    expect(filters.value()).toMatchObject({ mode: "years", years: [2016, 2016] });
    dispose();
  });
});

it("keeps a clicked edition year outside the catalogue domain until the filter is edited", () => {
  createRoot((dispose) => {
    const filters = createScopedFilters(
      () => "albums",
      () => [2000, 2026],
    );
    filters.select("albums", { mode: "years", years: [1971, 1971] }, 1971);
    expect(filters.value().years).toEqual([1971, 1971]);
    expect(filters.yearDomain()).toEqual([1971, 2026]);
    filters.set({ ...filters.value(), query: "live" });
    expect(filters.value().years).toEqual([1971, 1971]);
    filters.set({ ...filters.value(), years: [2000, 2018] });
    expect(filters.value().years).toEqual([2000, 2018]);
    expect(filters.yearDomain()).toEqual([2000, 2026]);
    dispose();
  });
});

it("does not reveal a previous login's searches in either visible or retained views", () => {
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("tags");
    const [owner, setOwner] = createSignal<object>({});
    const filters = createScopedFilters(section, () => [1980, 2026], owner);
    filters.set({ ...filters.value(), query: "Private tag" });
    setSection("collections");
    filters.set({ ...filters.value(), query: "Private collection" });
    setSection("albums");
    filters.set({ ...filters.value(), query: "Personal note text" });
    setOwner({});
    expect(filters.value().query).toBe("");
    setSection("tags");
    expect(filters.value().query).toBe("");
    setSection("collections");
    expect(filters.value().query).toBe("");
    // Returning to the same account has a new exact context generation.
    setOwner({});
    expect(filters.value().query).toBe("");
    dispose();
  });
});

it("retains current-owner criteria on catalogue refresh and retires navigation-provided searches too", () => {
  createRoot((dispose) => {
    const [owner, setOwner] = createSignal<object>({});
    const [domain, setDomain] = createSignal<readonly [number, number]>([1980, 2025]);
    const filters = createScopedFilters(() => "albums", domain, owner);
    filters.select("albums", { query: "Current note", mode: "alphabet", alphabet: [3, 9] });
    setDomain([1970, 2026]);
    expect(filters.value()).toMatchObject({
      query: "Current note",
      mode: "alphabet",
      alphabet: [3, 9],
    });
    setOwner({});
    expect(filters.value()).toMatchObject({ query: "", mode: "none", years: [1970, 2026] });
    dispose();
  });
});

it("keeps each pinned collection independent from Albums and the collection manager", () => {
  createRoot((dispose) => {
    const first = "collection:11111111-1111-4111-8111-111111111111" as const;
    const second = "collection:22222222-2222-4222-8222-222222222222" as const;
    const [scope, setScope] = createSignal<Section | `collection:${string}`>(first);
    const [owner, setOwner] = createSignal<object>({});
    const filters = createScopedFilters(scope, () => [1980, 2026], owner);
    expect(filters.value().mode).toBe("none");
    filters.set({ ...filters.value(), query: "Jazz", recentOnly: true });
    for (const next of [second, "collections", "albums"] as const) {
      setScope(next);
      expect(filters.value().query).toBe("");
      expect(filters.value().recentOnly).toBeUndefined();
    }
    setScope(first);
    expect(filters.value()).toMatchObject({ query: "Jazz", recentOnly: true });
    setOwner({});
    expect(filters.value()).toMatchObject({ query: "", mode: "none" });
    dispose();
  });
});

it("starts Genres with both rails hidden and retains a deliberate year selection", () => {
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("genres");
    const filters = createScopedFilters(section, () => [1980, 2025]);
    expect(filters.value().mode).toBe("none");
    filters.set({ ...filters.value(), mode: "years", years: [2000, 2010] });
    setSection("albums");
    setSection("genres");
    expect(filters.value().mode).toBe("years");
    expect(filters.value().years).toEqual([2000, 2010]);
    dispose();
  });
});

it.each(["boxsets", "compilations"] as const)("starts %s with both rails closed", (section) => {
  createRoot((dispose) => {
    const filters = createScopedFilters(
      () => section,
      () => [1970, 2026],
    );
    expect(filters.value().mode).toBe("none");
    filters.set({ ...filters.value(), mode: "years" });
    expect(filters.value().mode).toBe("years");
    dispose();
  });
});

it("reads the saved Tracks query while another catalogue has the focus", () =>
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("tracks");
    const filters = createScopedFilters(section, () => [1980, 2026]);
    filters.set({ ...filters.value(), query: "nacre" });
    setSection("albums");
    expect(filters.value().query).toBe("");
    expect(filters.forSection("tracks").query).toBe("nacre");
    dispose();
  }));

it("starts Tracks with both rails collapsed and retains an explicit choice on return", () => {
  createRoot((dispose) => {
    const [section, setSection] = createSignal<Section>("tracks");
    const filters = createScopedFilters(section, () => [1980, 2025]);
    expect(filters.value().mode).toBe("none");
    filters.set({ ...filters.value(), mode: "alphabet" });
    setSection("countries");
    setSection("tracks");
    expect(filters.value().mode).toBe("alphabet");
    dispose();
  });
});
