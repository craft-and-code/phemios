import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { coverSections } from "./cover-sizing";
import { artistAlbumOrders } from "./artist-presentation";
import {
  createToolPreferences,
  readToolPreferences,
  saveToolPreferences,
} from "./tool-preferences";
const store = () => {
  let held: string | null = null;
  return {
    getItem: () => held,
    setItem: (_key: string, value: string) => {
      held = value;
    },
  };
};
it("retains scan and enrichment options together with the chosen track display size", () => {
  const storage = store();
  saveToolPreferences(storage, { full: true, threads: 8 });
  saveToolPreferences(storage, { lyrics: true, excluded: ["server"], trackPageSize: 100 });
  expect(readToolPreferences(storage)).toMatchObject({
    full: true,
    threads: 8,
    lyrics: true,
    excluded: ["server"],
    trackPageSize: 100,
  });
});
it("preserves corrupt stores and refuses invalid choices instead of overwriting them", () => {
  const storage = store();
  storage.setItem("", "bad");
  expect(() => saveToolPreferences(storage, { full: true })).toThrow();
  expect(storage.getItem()).toBe("bad");
  for (const patch of [{ threads: -1 }, { trackPageSize: 10000 }, { threads: 2.5 }])
    expect(() => saveToolPreferences(store(), patch)).toThrow();
});
it("does not change the selected setting when saving fails", () => {
  const prefs = createToolPreferences({
    getItem: () => null,
    setItem: () => {
      throw new Error("Disk full");
    },
  });
  prefs.update({ trackPageSize: 100 });
  expect(prefs.value().trackPageSize).toBe(50);
  expect(prefs.error()).toContain("Disk full");
});

it("migrates enrichment choices with Discogs disabled and persists its explicit selection", () => {
  const storage = store();
  saveToolPreferences(storage, { discogs: true });
  expect(readToolPreferences(storage).discogs).toBe(true);
  storage.setItem(
    "phemios.tools.v1",
    JSON.stringify({
      full: false,
      threads: 0,
      summaries: true,
      covers: true,
      fanart: false,
      lyrics: false,
      excluded: [],
      trackPageSize: 50,
    }),
  );
  expect(readToolPreferences(storage).discogs).toBe(false);
  expect(() => saveToolPreferences(storage, { discogs: 42 as unknown as boolean })).toThrow();
});

it("shows missing releases by default, migrates old stores and saves the choice without changing other options", () => {
  const storage = store();
  expect(readToolPreferences(storage).showMissingAlbums).toBe(true);
  saveToolPreferences(storage, { threads: 4 });
  const old = JSON.parse(storage.getItem()!);
  delete old.showMissingAlbums;
  storage.setItem("", JSON.stringify(old));
  expect(readToolPreferences(storage).showMissingAlbums).toBe(true);
  saveToolPreferences(storage, { showMissingAlbums: false });
  expect(readToolPreferences(storage)).toMatchObject({ showMissingAlbums: false, threads: 4 });
  expect(() =>
    saveToolPreferences(storage, { showMissingAlbums: "false" as unknown as boolean }),
  ).toThrow();
  expect(readToolPreferences(storage).showMissingAlbums).toBe(false);
});

it("migrates cover sizing and persists bounded per-view overrides without losing other choices", () => {
  const storage = store();
  expect(readToolPreferences(storage)).toMatchObject({ coverSize: 150, coverSizes: {} });
  saveToolPreferences(storage, { coverSize: 180, coverSizes: { albums: 220 }, full: true });
  expect(readToolPreferences(storage)).toMatchObject({
    coverSize: 180,
    coverSizes: { albums: 220 },
    full: true,
  });
  saveToolPreferences(storage, { coverSize: 200, coverSizes: {} });
  expect(readToolPreferences(storage).coverSizes).toEqual({});
  for (const patch of [
    { coverSize: 90 },
    { coverSize: 151 },
    { coverSize: 290 },
    { coverSizesLinked: "true" },
    { coverSizes: { albums: 1000 } },
    { coverSizes: { radio: 150 } },
  ])
    expect(() => saveToolPreferences(storage, patch as never)).toThrow();
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.coverSize;
  delete legacy.coverSizes;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage)).toMatchObject({
    coverSize: 150,
    coverSizes: {},
    full: true,
  });
});

it("keeps independent settings scoped to each view", () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  const storage = store();
  let dispose!: () => void;
  const [first, second] = createRoot((cleanup) => {
    dispose = cleanup;
    return [createToolPreferences(storage), createToolPreferences(storage)] as const;
  });
  first.update({ coverSizesLinked: false });
  first.previewCoverSize("albums", 210);
  expect(first.coverSize("albums")).toBe(210);
  expect(second.coverSize("albums")).toBe(150);
  expect(readToolPreferences(storage).coverSizes).toEqual({});
  first.setCoverSize("albums", 220);
  first.setCoverSize("favourites", 200);
  second.setCoverSize("rated", 190);
  first.setCoverSize("tags", 120);
  expect(second.coverSize("albums")).toBe(220);
  expect(second.coverSize("favourites")).toBe(200);
  expect(first.coverSize("rated")).toBe(190);
  expect(second.coverSize("tags")).toBe(120);
  expect(first.coverSize("genres")).toBe(150);
  second.update({ coverSize: 180, coverSizes: {} });
  expect(first.value()).toMatchObject({ coverSize: 180, coverSizes: {} });
  expect(first.coverSize("tags")).toBe(180);
  dispose();
  vi.unstubAllGlobals();
});

it("persists all artist presentations and migrates existing account choices", () => {
  const storage = store();
  expect(readToolPreferences(storage).artistView).toBe("discography");
  for (const artistView of ["editorial", "discography"] as const) {
    saveToolPreferences(storage, { artistView });
    expect(readToolPreferences(storage).artistView).toBe(artistView);
  }
  const legacy = JSON.parse(storage.getItem()!);
  legacy.artistView = "portrait";
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage).artistView).toBe("discography");
  delete legacy.artistView;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage).artistView).toBe("discography");
  expect(() => saveToolPreferences(storage, { artistView: "unknown" as never })).toThrow();
  expect(readToolPreferences(storage).artistView).toBe("discography");
});

it("persists every artist album order and gives existing profiles the automatic choice", () => {
  const storage = store();
  saveToolPreferences(storage, { full: true });
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.artistAlbumOrder;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage)).toMatchObject({ artistAlbumOrder: "automatic", full: true });
  for (const artistAlbumOrder of artistAlbumOrders) {
    saveToolPreferences(storage, { artistAlbumOrder });
    expect(readToolPreferences(storage)).toMatchObject({ artistAlbumOrder, full: true });
  }
  const current = storage.getItem();
  expect(() => saveToolPreferences(storage, { artistAlbumOrder: "unknown" as never })).toThrow();
  expect(storage.getItem()).toEqual(current);
});

it("retains individual analysis disclosures and migrates earlier tool settings", () => {
  const storage = store();
  expect(readToolPreferences(storage).analysisSections).toEqual([]);
  saveToolPreferences(storage, { analysisSections: ["integrity", "identity"] });
  saveToolPreferences(storage, { threads: 2 });
  expect(readToolPreferences(storage).analysisSections).toEqual(["integrity", "identity"]);
  for (const value of [["foreign"], ["identity", "identity"], false])
    expect(() => saveToolPreferences(storage, { analysisSections: value as never })).toThrow();
  expect(readToolPreferences(storage).analysisSections).toEqual(["integrity", "identity"]);
});

it("keeps the last acknowledged analysis sections after a rejected write and restores them on remount", () => {
  const storage = store();
  saveToolPreferences(storage, { analysisSections: ["detection", "identity"] });
  const saved = storage.getItem();
  const prefs = createToolPreferences({
    getItem: storage.getItem,
    setItem: () => {
      throw new Error("Disk full");
    },
  });
  prefs.update({ analysisSections: [] });
  expect(prefs.error()).toContain("Disk full");
  expect(prefs.value().analysisSections).toEqual(["detection", "identity"]);
  expect(storage.getItem()).toBe(saved);
  expect(createToolPreferences(storage).value().analysisSections).toEqual([
    "detection",
    "identity",
  ]);
});

it("keeps discography downloads opt-in while migrating and saving the independent missing-display choice", () => {
  const storage = store();
  expect(readToolPreferences(storage)).toMatchObject({
    discography: false,
    showMissingAlbums: true,
  });
  saveToolPreferences(storage, { discography: true });
  saveToolPreferences(storage, { showMissingAlbums: false });
  expect(readToolPreferences(storage)).toMatchObject({
    discography: true,
    showMissingAlbums: false,
  });
  const old = JSON.parse(storage.getItem()!);
  delete old.discography;
  storage.setItem("phemios.tools.v1", JSON.stringify(old));
  expect(readToolPreferences(storage)).toMatchObject({
    discography: false,
    showMissingAlbums: false,
  });
  const retained = storage.getItem();
  expect(() =>
    saveToolPreferences(storage, { discography: "true" as unknown as boolean }),
  ).toThrow();
  expect(storage.getItem()).toBe(retained);
});

it("migrates the album alphabet threshold and refuses invalid limits without changing stored settings", () => {
  const storage = store();
  expect(readToolPreferences(storage).albumAlphabetThreshold).toBe(1000);
  saveToolPreferences(storage, { albumAlphabetThreshold: 500 });
  expect(readToolPreferences(storage).albumAlphabetThreshold).toBe(500);
  saveToolPreferences(storage, { albumAlphabetThreshold: 0 });
  for (const limit of [-1, 1.5, 1000001, NaN])
    expect(() => saveToolPreferences(storage, { albumAlphabetThreshold: limit })).toThrow();
  expect(readToolPreferences(storage).albumAlphabetThreshold).toBe(0);
});

it("retains a separate artist index threshold while migrating existing account settings", () => {
  const storage = store();
  expect(readToolPreferences(storage).artistAlphabetThreshold).toBe(200);
  saveToolPreferences(storage, { albumAlphabetThreshold: 4000, artistAlphabetThreshold: 50 });
  expect(readToolPreferences(storage)).toMatchObject({
    albumAlphabetThreshold: 4000,
    artistAlphabetThreshold: 50,
  });
  for (const value of [-1, 0.5, 1000001, NaN])
    expect(() => saveToolPreferences(storage, { artistAlphabetThreshold: value })).toThrow();
  saveToolPreferences(storage, { artistAlphabetThreshold: 0 });
  expect(readToolPreferences(storage).albumAlphabetThreshold).toBe(4000);
  const old = JSON.parse(storage.getItem()!);
  delete old.artistAlphabetThreshold;
  storage.setItem("phemios.tools.v1", JSON.stringify(old));
  expect(readToolPreferences(storage).artistAlphabetThreshold).toBe(200);
});

it("migrates artist publication filters and retains an explicit section layout", () => {
  const storage = store();
  expect(readToolPreferences(storage).artistPublicationView).toBe("filters");
  saveToolPreferences(storage, { artistPublicationView: "sections" });
  saveToolPreferences(storage, { threads: 4 });
  expect(readToolPreferences(storage)).toMatchObject({
    artistPublicationView: "sections",
    threads: 4,
  });
  expect(() =>
    saveToolPreferences(storage, { artistPublicationView: "invalid" as never }),
  ).toThrow();
  expect(readToolPreferences(storage).artistPublicationView).toBe("sections");
  const old = JSON.parse(storage.getItem()!);
  delete old.artistPublicationView;
  storage.setItem("", JSON.stringify(old));
  expect(readToolPreferences(storage).artistPublicationView).toBe("filters");
});

it("defaults to mixed personal results and keeps the saved section choice across other edits", () => {
  const storage = store();
  expect(readToolPreferences(storage).personalResultsView).toBe("mixed");
  saveToolPreferences(storage, { personalResultsView: "sections" });
  saveToolPreferences(storage, { threads: 4 });
  expect(readToolPreferences(storage)).toMatchObject({
    personalResultsView: "sections",
    threads: 4,
  });
  expect(() => saveToolPreferences(storage, { personalResultsView: "invalid" as never })).toThrow();
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.personalResultsView;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage).personalResultsView).toBe("mixed");
});

it("keeps the old slideshow duration for legacy accounts and persists an explicit duration", () => {
  const storage = store();
  saveToolPreferences(storage, { artistPublicationView: "sections" });
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.artistSlideshowSeconds;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage).artistSlideshowSeconds).toBe(3.5);
  saveToolPreferences(storage, { artistSlideshowSeconds: 8 });
  saveToolPreferences(storage, { threads: 4 });
  expect(() => saveToolPreferences(storage, { artistSlideshowSeconds: 0 })).toThrow();
  expect(readToolPreferences(storage)).toMatchObject({ artistSlideshowSeconds: 8, threads: 4 });
});

it("keeps Music credits opt-in, including legacy preferences", () => {
  const storage = store();
  expect(readToolPreferences(storage).credits).toBe(false);
  saveToolPreferences(storage, { credits: true });
  expect(readToolPreferences(storage).credits).toBe(true);
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.credits;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage).credits).toBe(false);
  expect(() => saveToolPreferences(storage, { credits: 42 as unknown as boolean })).toThrow();
});

it("shares cover sizes by default and restores earlier per-view choices after unlinking", () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const storage = store();
  saveToolPreferences(storage, { coverSize: 170, coverSizes: { albums: 240, tags: 130 } });
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.coverSizesLinked;
  storage.setItem("", JSON.stringify(legacy));
  const write = vi.spyOn(storage, "setItem");
  createRoot((dispose) => {
    try {
      const albums = createToolPreferences(storage);
      const preferences = createToolPreferences(storage);
      expect(readToolPreferences(storage).coverSizesLinked).toBe(true);
      expect(albums.coverSize("albums")).toBe(170);
      albums.previewCoverSize("albums", 230);
      expect(albums.coverSize("albums")).toBe(230);
      expect(write).not.toHaveBeenCalled();
      albums.setCoverSize("albums", 230);
      expect(write).toHaveBeenCalledTimes(1);
      expect(preferences.coverSize()).toBe(230);
      for (const section of coverSections) expect(preferences.coverSize(section)).toBe(230);
      expect(albums.coverSizeDefault("tags")).toBe(150);
      preferences.update({ coverSizesLinked: false });
      expect(albums.coverSize("albums")).toBe(240);
      expect(albums.coverSize("tags")).toBe(130);
      expect(albums.coverSize("collections")).toBe(230);
      expect(albums.coverSizeDefault("tags")).toBe(230);
      preferences.setCoverSize("rated", 210);
      preferences.setCoverSize(undefined, 180);
      expect(albums.coverSize("rated")).toBe(210);
      expect(albums.coverSize("collections")).toBe(180);
      preferences.update({ coverSizesLinked: true });
      expect(albums.coverSize("rated")).toBe(180);
      expect(albums.coverSize("albums")).toBe(180);
      expect(readToolPreferences(storage).coverSizes).toEqual({
        albums: 240,
        tags: 130,
        rated: 210,
      });
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
  });
});

it("remembers one card per edition and migrates older profiles to grouped albums", () => {
  const storage = store();
  expect(readToolPreferences(storage).artistEditionView).toBe("grouped");
  saveToolPreferences(storage, { artistEditionView: "separate" });
  saveToolPreferences(storage, { threads: 2 });
  expect(readToolPreferences(storage).artistEditionView).toBe("separate");
  const legacy = JSON.parse(storage.getItem()!);
  delete legacy.artistEditionView;
  storage.setItem("", JSON.stringify(legacy));
  expect(readToolPreferences(storage).artistEditionView).toBe("grouped");
});
