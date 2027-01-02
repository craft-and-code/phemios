import { isRelationReference } from "../library/relation-browser";
import type { MusicEntityKind } from "../library/music-entity";
import { referenceSource } from "../library/sources";
import { collectionSearchInput, validSearchInput } from "../library/search-input";
import { isCollectionMenuId, validCollectionId, type CollectionMenuId } from "./collection-menu";
import { t } from "../i18n";
import { isTidalAlbumId } from "../library/tidal-embed";
import { podcastUrl } from "../podcasts/feed";
import { parseMoodLocation, type MoodLocation } from "./mood-route";
export type Section =
  | "search"
  | "identify"
  | "home"
  | "cd"
  | "concerts"
  | "encyclopedia"
  | "achievements"
  | "artists"
  | "physical"
  | "albums"
  | "tracks"
  | "boxsets"
  | "compilations"
  | "countries"
  | "genres"
  | "composers"
  | "labels"
  | "moods"
  | "playback"
  | "rated"
  | "tags"
  | "favourites"
  | "collections"
  | "history"
  | "playlists"
  | "mtv"
  | "streaming"
  | "podcasts"
  | "radio"
  | "doctor"
  | "analysis"
  | "tag-editor"
  | "relations"
  | "folders"
  | "players"
  | "statistics"
  | "settings"
  | "advanced-search";
const doctorReports = [
  "health",
  "credits",
  "playback",
  "dsp",
  "integrity",
  "duplicates",
  "reattachments",
  "artwork",
  "application",
] as const;
export type DoctorReport = (typeof doctorReports)[number];

export type Route =
  | {
      kind: "section";
      section: Section;
      query?: string;
      searchSource?: "local" | "server";
      podcastShow?: string;
      tidalAlbum?: string;
      dspAlbum?: string;
      doctorReport?: DoctorReport;
      relationReference?: string;
      moodLocation?: MoodLocation;
      targetCollection?: string;
      targetSource?: "local" | "server";
      collectionCreation?: "workshop" | "classic";
      tab?:
        | "accounts"
        | "ai"
        | "dj"
        | "services"
        | "playback"
        | "excluded-tracks"
        | "aede"
        | "language";
      collectionMenu?: CollectionMenuId;
    }
  | { kind: "artist" | "label"; reference: string }
  | { kind: "album"; reference: string; contribute?: true }
  | { kind: "track"; reference: string; discover?: true }
  | { kind: MusicEntityKind; reference: string; trackReference?: string }
  | { kind: "not-found" };

export const sections: readonly { id: Section; label: string; symbol: string }[] = [
  { id: "artists", label: t("Artistes"), symbol: "users" },
  { id: "albums", label: t("Albums"), symbol: "disc" },
  { id: "tracks", label: t("Pistes"), symbol: "list" },
  { id: "countries", label: t("Pays"), symbol: "globe" },
  { id: "genres", label: t("Genres"), symbol: "genres" },
  { id: "composers", label: t("Compositeurs"), symbol: "note" },
  { id: "compilations", label: t("Compilations"), symbol: "layers" },
  { id: "boxsets", label: t("Coffrets"), symbol: "boxsets" },
  { id: "labels", label: t("Labels"), symbol: "label" },
  { id: "physical", label: t("Collection physique"), symbol: "physical" },
  { id: "moods", label: t("Ambiances"), symbol: "moods" },
  { id: "favourites", label: t("Favoris"), symbol: "heart" },
  { id: "rated", label: t("Notes"), symbol: "star" },
  { id: "tags", label: t("Étiquettes"), symbol: "tags" },
  { id: "collections", label: t("Collections"), symbol: "library" },
  { id: "history", label: t("Historique"), symbol: "history" },
  { id: "playlists", label: t("Listes de lecture"), symbol: "playlist" },
  { id: "mtv", label: "MTV", symbol: "tv" },
  { id: "radio", label: t("Radio"), symbol: "radio" },
  { id: "podcasts", label: t("Podcasts"), symbol: "podcast" },
  { id: "streaming", label: t("Streaming"), symbol: "streaming" },
  { id: "cd", label: t("CD, DVD et Blu‑ray"), symbol: "cd" },
  { id: "relations", label: t("Relations"), symbol: "graph" },
  { id: "encyclopedia", label: t("Encyclopédie"), symbol: "book" },
  { id: "doctor", label: "Diagnostic", symbol: "doctor" },
  { id: "analysis", label: t("Analyses"), symbol: "wave" },
  { id: "tag-editor", label: t("Éditeur de tags"), symbol: "file-edit" },
  { id: "statistics", label: t("Statistiques"), symbol: "stats" },
  { id: "folders", label: t("Dossiers"), symbol: "folder" },
  { id: "players", label: t("Lecteurs externes"), symbol: "drive" },
];

/** Hash navigation works in native packaged assets without server rewrites. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "");
  if (!path) return { kind: "section", section: "home" };
  if (path.startsWith("search?") || path === "search") {
    const params = new URLSearchParams(path.includes("?") ? path.slice(path.indexOf("?") + 1) : "");
    const query = params.get("q") ?? "";
    const source = params.get("source");
    if (
      ![...params.keys()].every((k) => k === "q" || k === "source") ||
      params.getAll("q").length > 1 ||
      params.getAll("source").length > 1 ||
      !validSearchInput(query) ||
      (source !== null &&
        (!collectionSearchInput(query) || (source !== "local" && source !== "server")))
    )
      return { kind: "not-found" };
    return {
      kind: "section",
      section: "search",
      query,
      ...(source ? { searchSource: source } : {}),
    };
  }
  if (path.startsWith("relations?")) {
    const params = new URLSearchParams(path.slice(10));
    const reference = params.get("ref");
    return params.size === 1 && reference && isRelationReference(reference)
      ? { kind: "section", section: "relations", relationReference: reference }
      : { kind: "not-found" };
  }
  if (path.startsWith("moods?")) {
    const moodLocation = parseMoodLocation(path.slice(6));
    return moodLocation
      ? { kind: "section", section: "moods", moodLocation }
      : { kind: "not-found" };
  }
  if (path.startsWith("streaming?")) {
    const params = new URLSearchParams(path.slice(10));
    const album = params.get("album");
    return params.size === 1 && album && isTidalAlbumId(album)
      ? { kind: "section", section: "streaming", tidalAlbum: album }
      : { kind: "not-found" };
  }
  if (path.startsWith("podcasts?")) {
    const params = new URLSearchParams(path.slice(9));
    if (params.size !== 1) return { kind: "not-found" };
    const feed = params.get("feed");
    const show = params.get("show");
    try {
      if (feed !== null)
        return { kind: "section", section: "podcasts", podcastShow: podcastUrl(feed) };
      const url = new URL(show ?? "");
      if (
        url.protocol === "https:" &&
        url.hostname === "podcasts.apple.com" &&
        !url.username &&
        !url.password &&
        !url.port &&
        /\/id[1-9]\d*$/.test(url.pathname)
      )
        return { kind: "section", section: "podcasts", podcastShow: show! };
    } catch {}
    return { kind: "not-found" };
  }
  if (path === "collections/new" || path === "collections/new/classic") {
    return {
      kind: "section",
      section: "collections",
      collectionCreation: path === "collections/new" ? "workshop" : "classic",
    };
  }
  if (path.startsWith("collections?")) {
    const params = new URLSearchParams(path.slice(12));
    const id = params.get("id"),
      source = params.get("source");
    return params.size === 2 && validCollectionId(id) && (source === "local" || source === "server")
      ? { kind: "section", section: "collections", targetCollection: id, targetSource: source }
      : { kind: "not-found" };
  }
  if (path.startsWith("collection/")) {
    const id = `collection:${path.slice("collection/".length)}`;
    return isCollectionMenuId(id)
      ? { kind: "section", section: "collections", collectionMenu: id }
      : { kind: "not-found" };
  }
  if (path === "achievements" || path === "concerts") return { kind: "section", section: "home" };
  if (path === "home") return { kind: "section", section: "home" };
  if (path === "recent") return { kind: "section", section: "albums" };
  const doctorReport = doctorReports.find((kind) => path === `doctor/${kind}`);
  if (doctorReport) return { kind: "section", section: "doctor", doctorReport };
  if (path.startsWith("playback?")) {
    const params = new URLSearchParams(path.slice(9));
    const reference = params.get("dsp");
    return params.size === 1 &&
      reference?.startsWith("release:") &&
      reference.length <= 4096 &&
      // oxlint-disable-next-line no-control-regex -- reject malformed external identities
      !/[\x00-\x1f\x7f]/.test(reference)
      ? { kind: "section", section: "playback", dspAlbum: reference }
      : { kind: "not-found" };
  }
  if (path === "playback") return { kind: "section", section: "playback" };
  if (path === "identify") return { kind: "section", section: "identify" };
  if (path === "advanced-search") return { kind: "section", section: "advanced-search" };
  if (path === "settings/accounts")
    return { kind: "section", section: "settings", tab: "accounts" };
  if (path === "settings/aede") return { kind: "section", section: "settings", tab: "aede" };
  if (path === "settings/ai") return { kind: "section", section: "settings", tab: "ai" };
  if (path === "settings/dj") return { kind: "section", section: "settings", tab: "dj" };
  if (path === "settings/services")
    return { kind: "section", section: "settings", tab: "services" };
  if (path === "settings/diagnostics")
    return { kind: "section", section: "doctor", doctorReport: "application" };
  if (path === "settings/language")
    return { kind: "section", section: "settings", tab: "language" };
  if (path === "settings/playback")
    return { kind: "section", section: "settings", tab: "playback" };
  if (path === "settings/excluded-tracks")
    return { kind: "section", section: "settings", tab: "excluded-tracks" };
  if (path === "settings") return { kind: "section", section: "settings" };
  const section = sections.find((candidate) => candidate.id === path);
  if (section) return { kind: "section", section: section.id };
  const match =
    /^(artist|album|track|label|work|recording|release-group|contributor|participations)\/([^/?]+)(?:\?(.+))?$/.exec(
      path,
    );
  if (match?.[1] && match[2]) {
    try {
      const reference = decodeURIComponent(match[2]);
      if (match[3] !== undefined) {
        const params = new URLSearchParams(match[3]);
        if (
          match[1] === "track" &&
          params.size === 1 &&
          params.get("discover") === "1" &&
          reference.startsWith("track:") &&
          isRelationReference(reference)
        )
          return { kind: "track", reference, discover: true };
        if (
          match[1] === "album" &&
          params.size === 1 &&
          params.get("contribute") === "1" &&
          reference.startsWith("release:") &&
          isRelationReference(reference)
        )
          return { kind: "album", reference, contribute: true };
        const trackReference = params.get("track");
        return match[1] === "recording" &&
          params.size === 1 &&
          trackReference?.startsWith("track:") &&
          isRelationReference(trackReference) &&
          referenceSource(reference) === referenceSource(trackReference)
          ? { kind: "recording", reference, trackReference }
          : { kind: "not-found" };
      }
      return { kind: match[1] as Extract<Route, { reference: string }>["kind"], reference };
    } catch {
      return { kind: "not-found" };
    }
  }
  return { kind: "not-found" };
}

/** Result states use the same semantic glyph as their navigation section. */
export function sectionIcon(section: Section): string {
  if (section === "home") return "home";
  return sections.find((item) => item.id === section)?.symbol ?? "disc";
}

/** Country browsing groups artists; Genres browses their album editions and title initials. */
export function artistCatalog(section: Section): boolean {
  return section === "artists" || section === "countries";
}

/** Catalogue views that display the account-private album completion marker. */
export function albumListeningCatalog(section: Section): boolean {
  return (
    section === "albums" ||
    section === "boxsets" ||
    section === "compilations" ||
    section === "composers" ||
    section === "genres"
  );
}

/** Name an actual origin page; utilities have no sidebar item, and entity names stay untranslated. */
export function navigationLabel(
  route: Route,
  sectionName: (section: Section, collectionMenu?: CollectionMenuId) => string,
  detailName: (detail: Extract<Route, { reference: string }>) => string | undefined,
): string {
  if (route.kind === "section") {
    if (route.section === "search") return t("Recherche");
    if (route.section === "identify") return t("Identifier un morceau");
    if (route.section === "home") return t("Accueil");
    if (route.section === "playback") return t("Lecture");
    if (route.section === "advanced-search") return t("Recherche avancée");
    if (route.section === "settings") return t("Paramètres");
    return sectionName(route.section, route.collectionMenu);
  }
  if (route.kind === "not-found") return t("Page introuvable");
  return (
    detailName(route) ??
    {
      artist: t("Artiste"),
      album: t("Album"),
      track: t("Piste"),
      label: t("Label"),
      work: t("Œuvre"),
      recording: t("Enregistrement"),
      "release-group": t("Éditions de l’album"),
      contributor: t("Contributeur"),
      participations: t("Participations"),
    }[route.kind]
  );
}
