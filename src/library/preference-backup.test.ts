import { saveToolPreferences, readToolPreferences } from "./tool-preferences";
import { defaultHomeSettings } from "../home/settings";
import { expect, it } from "vitest";
import {
  exportPreferenceBackup,
  parsePreferenceBackup,
  applyPreferenceBackup,
} from "./preference-backup";
import { defaultMenuOrder } from "../navigation/menu-preferences";
import { accountNameKey } from "./account-preference-keys";
import { defaultPreferences } from "./preferences";
function store() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}
it("excludes the account name from portable settings and refuses an injected name", () => {
  const source = store();
  source.setItem(accountNameKey, JSON.stringify("Élodie"));
  const snapshot = JSON.parse(exportPreferenceBackup(source));
  expect(snapshot.values).not.toHaveProperty([accountNameKey]);
  snapshot.values[accountNameKey] = "Camille";
  expect(() => parsePreferenceBackup(JSON.stringify(snapshot))).toThrow();
});
it("exports floating lyrics by default and keeps a saved playback scene", () => {
  const storage = store();
  expect(parsePreferenceBackup(exportPreferenceBackup(storage))["phemios.visualizer"]).toBe(
    "floating",
  );
  storage.setItem("phemios.visualizer", JSON.stringify("sphere"));
  expect(parsePreferenceBackup(exportPreferenceBackup(storage))["phemios.visualizer"]).toBe(
    "sphere",
  );
});
it("round-trips renamed menus, hidden order, shortcuts and language without native credentials", () => {
  const from = store(),
    to = store();
  from.setItem(
    "phemios.navigation.v1",
    JSON.stringify({
      version: 5,
      order: defaultMenuOrder(),
      hidden: ["radio"],
      labels: { doctor: "Mon diagnostic" },
    }),
  );
  from.setItem("phemios.appearance", JSON.stringify({ ...defaultPreferences, language: "fr" }));
  from.setItem("private-key", "not portable");
  const raw = exportPreferenceBackup(from);
  expect(raw).not.toContain("not portable");
  const values = parsePreferenceBackup(raw);
  applyPreferenceBackup(to, values);
  expect(to.getItem("phemios.navigation.v1")).toBe(from.getItem("phemios.navigation.v1"));
  expect(to.getItem("phemios.shortcuts.v1")).toContain("Space");
  expect(to.getItem("phemios.appearance")).toContain('"language":"fr"');
});
it("rejects unknown versions, unknown keys, invalid options and nested secrets before mutation", () => {
  const valid = JSON.parse(exportPreferenceBackup(store()));
  for (const change of [
    { ...valid, version: 2 },
    { ...valid, values: { ...valid.values, apiKey: "excluded" } },
    { ...valid, values: { ...valid.values, "phemios.duration": "no" } },
    {
      ...valid,
      values: {
        ...valid.values,
        "phemios.audio.v1": { ...valid.values["phemios.audio.v1"], secret: "excluded" },
      },
    },
  ])
    expect(() => parsePreferenceBackup(JSON.stringify(change))).toThrow();
});
it("restores earlier values if one write fails and keeps unrelated data intact", () => {
  const destination = store();
  destination.setItem("phemios.duration", "true");
  destination.setItem("personal-data", "untouched");
  const previous = [...destination.values];
  let fail = true;
  const target = {
    ...destination,
    setItem: (key: string, raw: string) => {
      if (key === "phemios.tools.v1" && fail) {
        fail = false;
        throw new Error("No space");
      }
      destination.setItem(key, raw);
    },
  };
  expect(() =>
    applyPreferenceBackup(target, parsePreferenceBackup(exportPreferenceBackup(store()))),
  ).toThrow("No space");
  expect([...destination.values]).toEqual(previous);
});

it("round-trips the cover-size mode and sizes in the account-safe backup", () => {
  const from = store(),
    to = store();
  saveToolPreferences(from, {
    coverSizesLinked: false,
    coverSize: 180,
    coverSizes: { albums: 240, genres: 120 },
  });
  applyPreferenceBackup(to, parsePreferenceBackup(exportPreferenceBackup(from)));
  expect(readToolPreferences(to)).toMatchObject({
    coverSizesLinked: false,
    coverSize: 180,
    coverSizes: { albums: 240, genres: 120 },
  });
});

it("includes the saved volume in portable preferences and accepts older backups without it", () => {
  const storage = store();
  storage.setItem(
    "phemios.audio.v1",
    JSON.stringify({ crossfadeMs: 0, repeat: "off", policy: "without-effects", volume: 0.18 }),
  );
  const backup = JSON.parse(exportPreferenceBackup(storage));
  expect(parsePreferenceBackup(JSON.stringify(backup))["phemios.audio.v1"]).toMatchObject({
    volume: 0.18,
  });
  delete backup.values["phemios.audio.v1"].volume;
  expect(() => parsePreferenceBackup(JSON.stringify(backup))).not.toThrow();
});

it("imports pre-awake backups and preserves an explicitly disabled screen preference", () => {
  const store = { getItem: () => null },
    current = JSON.parse(exportPreferenceBackup(store));
  expect(current.values["phemios.keep-awake"]).toBe(true);
  current.values["phemios.keep-awake"] = false;
  expect(parsePreferenceBackup(JSON.stringify(current))["phemios.keep-awake"]).toBe(false);
  delete current.values["phemios.keep-awake"];
  expect(parsePreferenceBackup(JSON.stringify(current))["phemios.keep-awake"]).toBe(true);
  current.values["phemios.keep-awake"] = "bad";
  expect(() => parsePreferenceBackup(JSON.stringify(current))).toThrow();
});

it("round-trips individual analysis disclosures and accepts older backups", () => {
  const from = store(),
    to = store();
  saveToolPreferences(from, { analysisSections: ["detection", "measurements"] });
  applyPreferenceBackup(to, parsePreferenceBackup(exportPreferenceBackup(from)));
  expect(readToolPreferences(to).analysisSections).toEqual(["detection", "measurements"]);
  const old = JSON.parse(exportPreferenceBackup(from));
  delete old.values["phemios.tools.v1"].analysisSections;
  expect(() => parsePreferenceBackup(JSON.stringify(old))).not.toThrow();
});

it("round-trips Home layout, explicit weather location and a passive profile image", () => {
  const from = store(),
    to = store(),
    home = defaultHomeSettings();
  home.layout.reverse();
  home.layout[0]!.visible = false;
  home.limits = { albums: 100, tracks: 10, artists: 50 };
  home.avatarUrl = "https://images.example/profile.jpg";
  home.location = { name: "Example city", latitude: 45, longitude: 2 };
  from.setItem("phemios.home.v1", JSON.stringify(home));
  applyPreferenceBackup(to, parsePreferenceBackup(exportPreferenceBackup(from)));
  expect(JSON.parse(to.getItem("phemios.home.v1")!)).toEqual(home);
});
it("accepts pre-Home backups without clearing a newer personal dashboard", () => {
  const old = JSON.parse(exportPreferenceBackup(store()));
  delete old.values["phemios.home.v1"];
  const parsed = parsePreferenceBackup(JSON.stringify(old));
  expect(Object.hasOwn(parsed, "phemios.home.v1")).toBe(false);
  const destination = store(),
    held = JSON.stringify({
      ...defaultHomeSettings(),
      avatarUrl: "https://images.example/kept.jpg",
    });
  destination.setItem("phemios.home.v1", held);
  applyPreferenceBackup(destination, parsed);
  expect(destination.getItem("phemios.home.v1")).toBe(held);
  old.values["phemios.home.v1"] = { version: 999 };
  expect(() => parsePreferenceBackup(JSON.stringify(old))).toThrow();
});

it("round-trips a captured window without inventing one for older backups", () => {
  const source = store(),
    target = store();
  const placement = { version: 1, x: -1280, y: 0, width: 1280, height: 860, maximized: false };
  source.setItem("phemios.window.v1", JSON.stringify(placement));
  const snapshot = JSON.parse(exportPreferenceBackup(source));
  expect(parsePreferenceBackup(JSON.stringify(snapshot))["phemios.window.v1"]).toEqual(placement);
  target.setItem("phemios.window.v1", JSON.stringify(placement));
  delete snapshot.values["phemios.window.v1"];
  applyPreferenceBackup(target, parsePreferenceBackup(JSON.stringify(snapshot)));
  expect(target.getItem("phemios.window.v1")).toBe(JSON.stringify(placement));
});
