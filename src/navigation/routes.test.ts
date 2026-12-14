import { expect, it } from "vitest";
import { parseRoute, artistCatalog, navigationLabel, sections } from "./routes";

it("opens stable references and refuses unknown or malformed URLs", () => {
  expect(parseRoute("#/artist/artist%3Astable")).toEqual({
    kind: "artist",
    reference: "artist:stable",
  });
  expect(parseRoute("#/tags")).toEqual({ kind: "section", section: "tags" });
  expect(parseRoute("#/unexpected")).toEqual({ kind: "not-found" });
  expect(parseRoute("#/artist/%XX")).toEqual({ kind: "not-found" });
  expect(parseRoute("")).toEqual({ kind: "section", section: "home" });
});

it("links directly to credit coverage without changing the library diagnostic route", () => {
  expect(parseRoute("#/doctor")).toEqual({ kind: "section", section: "doctor" });
  expect(parseRoute("#/doctor/health")).toEqual({
    kind: "section",
    section: "doctor",
    doctorReport: "health",
  });
  expect(parseRoute("#/doctor/playback")).toEqual({
    kind: "section",
    section: "doctor",
    doctorReport: "playback",
  });
  expect(parseRoute("#/doctor/credits")).toEqual({
    kind: "section",
    section: "doctor",
    doctorReport: "credits",
  });
});

it("treats a former Support link as an unknown page", () => {
  expect(parseRoute("#/support")).toEqual({ kind: "not-found" });
});

it("reserves an empty advanced-search workspace outside sidebar menus", () => {
  expect(parseRoute("#/advanced-search")).toEqual({ kind: "section", section: "advanced-search" });
});

it("opens provider configuration in the external-services settings tab", () => {
  expect(parseRoute("#/settings/services")).toEqual({
    kind: "section",
    section: "settings",
    tab: "services",
  });
  expect(parseRoute("#/settings/not-a-tab").kind).toBe("not-found");
});

it("uses album names and album counts for Genres while retaining artist-based Countries", () => {
  expect(artistCatalog("genres")).toBe(false);
  expect(artistCatalog("albums")).toBe(false);
  expect(artistCatalog("artists")).toBe(true);
  expect(artistCatalog("countries")).toBe(true);
});

it("names playback and utility origins without sending detail returns to a catalog fallback", () => {
  const menu = (section: string) => `Custom ${section}`;
  expect(navigationLabel(parseRoute("#/playback"), menu, () => undefined)).toBe("Lecture");
  expect(navigationLabel(parseRoute("#/settings/services"), menu, () => undefined)).toBe(
    "Paramètres",
  );
  expect(navigationLabel(parseRoute("#/advanced-search"), menu, () => undefined)).toBe(
    "Recherche avancée",
  );
  expect(navigationLabel(parseRoute("#/genres"), menu, () => undefined)).toBe("Custom genres");
});

it("keeps resolved detail names literal and supplies an honest unknown-detail label", () => {
  const route = parseRoute("#/track/track%3Anacre");
  expect(
    navigationLabel(
      route,
      () => "Catalogue",
      () => "Untranslated title",
    ),
  ).toBe("Untranslated title");
  expect(
    navigationLabel(
      route,
      () => "Catalogue",
      () => undefined,
    ),
  ).toBe("Piste");
});

it("keeps the existing playlists route with its new shared navigation and Settings label", () => {
  expect(parseRoute("#/playlists")).toEqual({ kind: "section", section: "playlists" });
  expect(sections.find((row) => row.id === "playlists")?.label).toBe("Listes de lecture");
});

it("places Folders immediately before external players and resolves its own view", () => {
  expect(parseRoute("#/folders")).toEqual({ kind: "section", section: "folders" });
  const ids = sections.map((s) => s.id);
  expect(ids.indexOf("folders")).toBe(ids.indexOf("players") - 1);
});

it("opens the audio configuration directly from an unavailable HQPlayer mode", () => {
  expect(parseRoute("#/settings/playback")).toEqual({
    kind: "section",
    section: "settings",
    tab: "playback",
  });
});

it("opens the Language and region preferences from the Home calendar", () => {
  expect(parseRoute("#/settings/language")).toEqual({
    kind: "section",
    section: "settings",
    tab: "language",
  });
});

it("opens the excluded-album-tracks preferences without adding a library menu", () => {
  expect(parseRoute("#/settings/excluded-tracks")).toEqual({
    kind: "section",
    section: "settings",
    tab: "excluded-tracks",
  });
});

it("opens the personal home through its own route without adding a sidebar menu", () => {
  expect(parseRoute("#/home")).toEqual({ kind: "section", section: "home" });
  expect(sections.some((row) => String(row.id) === "home")).toBe(false);
  expect(parseRoute("")).toEqual({ kind: "section", section: "home" });
});

it("opens box sets immediately after Compilations and shares the album completion markers", () => {
  expect(parseRoute("#/boxsets")).toEqual({ kind: "section", section: "boxsets" });
  expect(sections.findIndex((row) => row.id === "compilations") + 1).toBe(
    sections.findIndex((row) => row.id === "boxsets"),
  );
});

it("opens streaming in the musical sources group", () => {
  expect(parseRoute("#/streaming")).toEqual({ kind: "section", section: "streaming" });
  expect(sections.find((row) => row.id === "streaming")?.symbol).toBe("streaming");
});

it("keeps global search literals separate from the origin route and admits only bounded result destinations", () => {
  expect(parseRoute("#/search?q=Morning%20%26%20evening")).toEqual({
    kind: "section",
    section: "search",
    query: "Morning & evening",
  });
  expect(parseRoute("#/search?q=a&q=b")).toEqual({ kind: "not-found" });
  expect(parseRoute("#/search?q=" + "x".repeat(121))).toEqual({ kind: "not-found" });
  expect(
    parseRoute(
      "#/podcasts?show=" + encodeURIComponent("https://podcasts.apple.com/fr/podcast/show/id123"),
    ),
  ).toMatchObject({ kind: "section", section: "podcasts" });
  expect(
    parseRoute("#/podcasts?show=" + encodeURIComponent("https://example.org/private")),
  ).toEqual({ kind: "not-found" });
  expect(parseRoute("#/collections?source=local&id=collection-" + "a".repeat(64))).toMatchObject({
    kind: "section",
    section: "collections",
    targetSource: "local",
  });
});

it("opens the exact podcast feed and rejects private or ambiguous feed destinations", () => {
  const url = "https://example.org/podcast/rss?show=1&lang=fr";
  const href = "#/podcasts?feed=" + encodeURIComponent(url);
  expect(parseRoute(href)).toEqual({ kind: "section", section: "podcasts", podcastShow: url });
  expect(parseRoute(href + "&show=another")).toEqual({ kind: "not-found" });
  expect(parseRoute("#/podcasts?feed=http%3A%2F%2F127.0.0.1%2Ffeed")).toEqual({
    kind: "not-found",
  });
});

it("preserves the recording's exact opening track without admitting another source", () => {
  const recording = "#/recording/recording%3A%40phemios%2Flocal%2Fone";
  const track = "track:@phemios/local/file?mix=live";
  expect(parseRoute(`${recording}?${new URLSearchParams({ track })}`)).toEqual({
    kind: "recording",
    reference: "recording:@phemios/local/one",
    trackReference: track,
  });
  expect(parseRoute(`${recording}?track=track%3A%40phemios%2Fserver%2Fother`).kind).toBe(
    "not-found",
  );
  expect(parseRoute(`${recording}?track=track%3Afirst&track=track%3Asecond`).kind).toBe(
    "not-found",
  );
});

it("opens the existing diagnostic journal from the playback report", () => {
  for (const [path, doctorReport] of [
    ["#/doctor/artwork", "artwork"],
    ["#/doctor/application", "application"],
    ["#/settings/diagnostics", "application"],
  ] as const)
    expect(parseRoute(path)).toEqual({ kind: "section", section: "doctor", doctorReport });
});

it("opens an album correction and private recovery without starting playback", () => {
  expect(parseRoute("#/playback?dsp=release%3A%40phemios%2Flocal%2Fexample")).toEqual({
    kind: "section",
    section: "playback",
    dspAlbum: "release:@phemios/local/example",
  });
  for (const path of [
    "#/playback?dsp=track%3Aa",
    "#/playback?dsp=release%3Aa&extra=1",
    "#/playback?dsp=release%3A%00",
  ])
    expect(parseRoute(path).kind).toBe("not-found");
  expect(parseRoute("#/doctor/reattachments")).toEqual({
    kind: "section",
    section: "doctor",
    doctorReport: "reattachments",
  });
});

it("opens discovery on a track detail without accepting unrelated parameters", () => {
  expect(parseRoute("#/track/track%3Aone?discover=1")).toEqual({
    kind: "track",
    reference: "track:one",
    discover: true,
  });
  expect(parseRoute("#/album/release%3Aone?discover=1")).toEqual({ kind: "not-found" });
  expect(parseRoute("#/track/track%3Aone?discover=1&discover=1")).toEqual({ kind: "not-found" });
});

it("opens a MusicBrainz draft only from a valid album reference", () => {
  const album = "release:@phemios/local/fictional";
  expect(parseRoute(`#/album/${encodeURIComponent(album)}?contribute=1`)).toEqual({
    kind: "album",
    reference: album,
    contribute: true,
  });
  expect(parseRoute("#/album/artist%3Afictional?contribute=1").kind).toBe("not-found");
  expect(parseRoute("#/album/release%3Afictional?contribute=1&contribute=1").kind).toBe(
    "not-found",
  );
});

it("opens Home from a saved Concerts link", () => {
  expect(parseRoute("#/concerts")).toEqual({ kind: "section", section: "home" });
});

it("opens the collection workshop and keeps the classic form inside Collections", () => {
  expect(parseRoute("#/collections/new")).toEqual({
    kind: "section",
    section: "collections",
    collectionCreation: "workshop",
  });
  expect(parseRoute("#/collections/new/classic")).toEqual({
    kind: "section",
    section: "collections",
    collectionCreation: "classic",
  });
  expect(parseRoute("#/collections")).toEqual({ kind: "section", section: "collections" });
});
