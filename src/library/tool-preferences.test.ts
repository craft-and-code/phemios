import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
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

it("updates mounted cover controls when settings change elsewhere without sending a second write", () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  const storage = store();
  let dispose!: () => void;
  const [first, second] = createRoot((cleanup) => {
    dispose = cleanup;
    return [createToolPreferences(storage), createToolPreferences(storage)] as const;
  });
  first.update({ coverSizes: { albums: 220 } });
  expect(second.value().coverSizes.albums).toBe(220);
  second.update({ coverSize: 180, coverSizes: {} });
  expect(first.value()).toMatchObject({ coverSize: 180, coverSizes: {} });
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
