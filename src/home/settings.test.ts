import { expect, it } from "vitest";
import { defaultHomeSettings, homeAvatarUrl, homeLocation, parseHomeSettings } from "./settings";
import type { HomeWidgetId } from "../components/home-dashboard/types";
import { homeAvatarInstruments } from "./avatar-instruments";

const formerDefaultIds: HomeWidgetId[] = [
  "profile",
  "clock",
  "weather",
  "events",
  "lastAlbum",
  "completedAlbums",
  "listeningTime",
  "personalSummary",
  "weeklyListening",
  "topArtists",
  "topAlbums",
  "topTracks",
  "genres",
  "radios",
  "podcasts",
  "achievements",
];
const formerDefault = () => ({
  ...defaultHomeSettings(),
  layout: formerDefaultIds.map((id) => ({ id, visible: true })),
});

it("places weekly listening immediately before the collection for new and untouched layouts", () => {
  const settings = defaultHomeSettings();
  const weekly = settings.layout.findIndex((row) => row.id === "weeklyListening");
  expect(settings.layout[weekly + 1]?.id).toBe("personalSummary");
  const saved = formerDefault();
  saved.layout.find((row) => row.id === "weeklyListening")!.visible = false;
  settings.layout[weekly]!.visible = false;
  expect(parseHomeSettings(saved)).toEqual(settings);
  // Another intentional move keeps the old pair and all its visibility intact.
  saved.layout.push(saved.layout.shift()!);
  const migrated = parseHomeSettings(saved);
  expect(
    migrated.layout.filter(
      (row) =>
        row.id !== "concerts" &&
        !["randomPlayback", "subscriptions", "recentAlbums"].includes(row.id),
    ),
  ).toEqual(saved.layout);
  const concerts = migrated.layout.findIndex((row) => row.id === "concerts");
  expect(migrated.layout[concerts + 1]?.id).toBe("achievements");
});

it("keeps a full hidden/reordered modular layout and all supported top limits", () => {
  const value = defaultHomeSettings();
  value.layout.reverse();
  value.layout[0]!.visible = false;
  value.limits = { albums: 100, tracks: 10, artists: 50 };
  value.avatarUrl = "https://images.example/profile.jpg";
  value.location = { name: "Example city", latitude: 48, longitude: 2 };
  expect(parseHomeSettings(value)).toEqual(value);
  expect(defaultHomeSettings().layout[0]!.id).toBe("profile");
});
it("refuses malformed or oversized settings instead of silently clearing the profile", () => {
  const defaults = defaultHomeSettings();
  for (const value of [
    null,
    { ...defaults, version: 2 },
    { ...defaults, hidden: true },
    { ...defaults, layout: [defaults.layout[0], defaults.layout[0]] },
    { ...defaults, limits: { albums: 11, tracks: 5, artists: 5 } },
  ])
    expect(() => parseHomeSettings(value)).toThrow();
  for (const url of [
    "javascript:alert(1)",
    "http://images.example/a.png",
    "https://user:pass@images.example/a.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png;base64," + "A".repeat(7000),
  ])
    expect(() => homeAvatarUrl(url)).toThrow();
  expect(homeAvatarUrl("https://images.example/photo.png")).toBe(
    "https://images.example/photo.png",
  );
  expect(() => homeLocation({ name: "Example", latitude: 91, longitude: 0 })).toThrow();
});

it("keeps only recognized medallions and refuses a competing photo", () => {
  const defaults = defaultHomeSettings();
  for (const avatarInstrument of Object.keys(homeAvatarInstruments)) {
    const value = { ...defaults, avatarInstrument };
    expect(parseHomeSettings(JSON.parse(JSON.stringify(value)))).toEqual(value);
  }
  for (const avatarInstrument of [null, "constructor", "data:image/svg+xml,test", "flute"]) {
    expect(() => parseHomeSettings({ ...defaults, avatarInstrument })).toThrow();
  }
  expect(() =>
    parseHomeSettings({
      ...defaults,
      avatarInstrument: "sax",
      avatarUrl: "https://images.example/profile.jpg",
    }),
  ).toThrow();
});
it("adds future registered widgets to an older valid layout without resetting existing order", () => {
  const value = defaultHomeSettings();
  const kept = value.layout.pop()!;
  const loaded = parseHomeSettings(value);
  expect(loaded.layout.at(-1)).toEqual(kept);
  expect(loaded.layout.slice(0, -1)).toEqual(value.layout);
});

it("migrates only the former default order while retaining visibility and custom layouts", () => {
  const oldIds = [
    "profile",
    "clock",
    "weather",
    "topAlbums",
    "topTracks",
    "topArtists",
    "lastAlbum",
    "completedAlbums",
    "listeningTime",
    "weeklyListening",
    "personalSummary",
    "radios",
    "podcasts",
    "genres",
  ] as const;
  const old = {
    ...defaultHomeSettings(),
    layout: oldIds.map((id) => ({ id, visible: id !== "weather" })),
  };
  const next = parseHomeSettings(old);
  expect(next.layout.slice(0, 7).map((row) => row.id)).toEqual([
    "profile",
    "clock",
    "weather",
    "events",
    "lastAlbum",
    "completedAlbums",
    "listeningTime",
  ]);
  expect(next.layout.find((row) => row.id === "weather")?.visible).toBe(false);
  old.layout.reverse();
  expect(parseHomeSettings(old).layout.slice(0, old.layout.length)).toEqual(old.layout);
  expect(parseHomeSettings(old).layout.filter((v) => v.id === "events")).toHaveLength(1);
});

it("moves the shipped top-first default to first-row identity and penultimate-row rankings", () => {
  const ids = [
    "topArtists",
    "topAlbums",
    "topTracks",
    "lastAlbum",
    "completedAlbums",
    "listeningTime",
    "personalSummary",
    "profile",
    "clock",
    "weather",
    "weeklyListening",
    "radios",
    "podcasts",
    "genres",
  ] as const;
  const next = parseHomeSettings({
    ...defaultHomeSettings(),
    layout: ids.map((id) => ({ id, visible: id !== "weather" })),
  });
  expect(next.layout.slice(0, 3).map((row) => row.id)).toEqual(["profile", "clock", "weather"]);
  expect(
    next.layout
      .filter((row) => !["randomPlayback", "subscriptions", "recentAlbums"].includes(row.id))
      .slice(-8)
      .map((row) => row.id),
  ).toEqual([
    "topArtists",
    "topAlbums",
    "topTracks",
    "genres",
    "radios",
    "podcasts",
    "concerts",
    "achievements",
  ]);
  expect(next.layout.find((row) => row.id === "weather")?.visible).toBe(false);
});

it("moves genres ahead of radios in the previous default while preserving visibility", () => {
  const previous = formerDefault();
  previous.layout = previous.layout.filter(
    (row) => row.id !== "events" && row.id !== "achievements",
  );
  const genres = previous.layout.find((row) => row.id === "genres")!;
  genres.visible = false;
  previous.layout = [...previous.layout.filter((row) => row.id !== "genres"), genres];
  const next = parseHomeSettings(previous);
  expect(
    next.layout
      .filter((row) => !["randomPlayback", "subscriptions", "recentAlbums"].includes(row.id))
      .slice(-5)
      .map((row) => row.id),
  ).toEqual(["genres", "radios", "podcasts", "concerts", "achievements"]);
  expect(next.layout.find((row) => row.id === "genres")?.visible).toBe(false);
});

it("places Events on the second row and migrates only the former default, retaining visibility", () => {
  const previous = formerDefault();
  previous.layout = previous.layout.filter((row) => row.id !== "events");
  previous.layout.splice(
    previous.layout.findIndex((row) => row.id === "topArtists"),
    0,
    { id: "events", visible: false },
  );
  const next = parseHomeSettings(previous);
  expect(
    defaultHomeSettings()
      .layout.slice(0, 4)
      .map((row) => row.id),
  ).toEqual(["profile", "clock", "weather", "events"]);
  expect(next.layout[3]).toEqual({ id: "events", visible: false });
  expect(next.layout.slice(4, 7).map((row) => row.id)).toEqual([
    "lastAlbum",
    "completedAlbums",
    "listeningTime",
  ]);
  previous.layout.reverse();
  expect(
    parseHomeSettings(previous).layout.filter(
      (row) =>
        row.id !== "concerts" &&
        !["randomPlayback", "subscriptions", "recentAlbums"].includes(row.id),
    ),
  ).toEqual(previous.layout);
});

it("adds Home trophies to the preceding default while retaining hidden widgets and explicit custom orders", () => {
  const previous = formerDefault();
  previous.layout = previous.layout.filter((row) => row.id !== "achievements");
  previous.layout.find((row) => row.id === "weather")!.visible = false;
  const next = parseHomeSettings(previous);
  expect(next.layout.map((row) => row.id)).toEqual(
    defaultHomeSettings().layout.map((row) => row.id),
  );
  expect(next.layout.find((row) => row.id === "weather")!.visible).toBe(false);
  previous.layout.reverse();
  expect(parseHomeSettings(previous).layout.slice(0, previous.layout.length)).toEqual(
    previous.layout,
  );
  expect(parseHomeSettings(previous).layout.at(-1)).toEqual({ id: "achievements", visible: true });
});

it("moves trophies to the end of the saved default and retains its visibility", () => {
  const previous = formerDefault();
  const trophies = previous.layout.pop()!;
  expect(trophies.id).toBe("achievements");
  previous.layout.splice(previous.layout.findIndex((row) => row.id === "personalSummary") + 1, 0, {
    ...trophies,
    visible: false,
  });
  expect(parseHomeSettings(previous).layout.at(-1)).toEqual({ ...trophies, visible: false });
});

it.each(["beforeTops", "last"])(
  "migrates the pre-trophies Events layout at %s to the second row",
  (position) => {
    const previous = formerDefault();
    previous.layout = previous.layout.filter(
      (row) => row.id !== "achievements" && row.id !== "events",
    );
    const at =
      position === "last"
        ? previous.layout.length
        : previous.layout.findIndex((row) => row.id === "topArtists");
    previous.layout.splice(at, 0, { id: "events", visible: false });
    const next = parseHomeSettings(previous);
    expect(next.layout[3]).toEqual({ id: "events", visible: false });
    expect(next.layout.map((row) => row.id)).toEqual(
      defaultHomeSettings().layout.map((row) => row.id),
    );
  },
);

it("recognises a legacy Events order re-saved after Trophies was appended", () => {
  const previous = formerDefault();
  previous.layout = previous.layout.filter((row) => !["events", "achievements"].includes(row.id));
  previous.layout.splice(
    previous.layout.findIndex((row) => row.id === "topArtists"),
    0,
    { id: "events", visible: true },
  );
  previous.layout.push({ id: "achievements", visible: false });
  const next = parseHomeSettings(previous);
  expect(next.layout[3]?.id).toBe("events");
  expect(next.layout.find((row) => row.id === "achievements")?.visible).toBe(false);
});

it("retires the legacy alarms widget without losing custom widget order or visibility", () => {
  const previous = defaultHomeSettings();
  previous.layout.reverse();
  previous.layout.find((row) => row.id === "weather")!.visible = false;
  const legacy = {
    ...previous,
    layout: [
      ...previous.layout.slice(0, 3),
      { id: "alarms", visible: true },
      ...previous.layout.slice(3),
    ],
  };
  expect(parseHomeSettings(legacy)).toEqual(previous);
  expect(legacy.layout.some((row) => row.id === "alarms")).toBe(true);
  expect(() =>
    parseHomeSettings({ ...legacy, layout: [...legacy.layout, { id: "alarms", visible: false }] }),
  ).toThrow();
  expect(() =>
    parseHomeSettings({ ...legacy, layout: [{ id: "alarms", visible: "yes" }] }),
  ).toThrow();
});

it("retires the alarms widget from the previous default while preserving hidden widgets", () => {
  const previous = defaultHomeSettings();
  previous.layout.find((row) => row.id === "clock")!.visible = false;
  const legacy = {
    ...previous,
    layout: [
      ...previous.layout.slice(0, 7),
      { id: "alarms", visible: false },
      ...previous.layout.slice(7),
    ],
  };
  expect(parseHomeSettings(legacy)).toEqual(previous);
  expect(previous.layout.some((row) => String(row.id) === "alarms")).toBe(false);
});
