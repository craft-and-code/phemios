import { t } from "../i18n";
import { parseHomeWeatherLocation, type HomeWeatherLocation } from "./weather-location";
import { homeWidgets } from "../components/home-dashboard/widgets";
import type { HomeDashboardLimits, HomeWidgetLayout } from "../components/home-dashboard/types";
import { isHomeAvatarInstrument, type HomeAvatarInstrument } from "./avatar-instruments";
export const homePreferenceKey = "phemios.home.v1";
/** Original local image budget, shared by the encoder and its visible file-picker hint. */
export const homeAvatarMaximumMiB = 16;
/** Leave room for the other Home fields inside one 8 KiB account preference. */
export const homeAvatarMaximumDataLength = 6500;
export type HomeLocation = HomeWeatherLocation;
export const homeRandomKinds = ["artist", "album", "track", "radio", "collection"] as const;
export type HomeRandomKind = (typeof homeRandomKinds)[number];
export interface HomeSettings {
  randomKind?: HomeRandomKind;
  version: 1;
  layout: HomeWidgetLayout[];
  limits: HomeDashboardLimits;
  avatarUrl?: string;
  avatarInstrument?: HomeAvatarInstrument;
  location?: HomeLocation;
}
export function defaultHomeSettings(): HomeSettings {
  return {
    version: 1,
    layout: homeWidgets.map(({ id, defaultVisible }) => ({
      id,
      visible: defaultVisible !== false,
    })),
    randomKind: "album",
    limits: { albums: 10, tracks: 5, artists: 5 },
  };
}
/** Profile images are passive raster data or explicit credential-free HTTPS links. */
export function homeAvatarUrl(raw: string): string {
  if (typeof raw !== "string") throw new Error(t("Photo invalide."));
  const value = raw.trim();
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    if (value.length > homeAvatarMaximumDataLength)
      throw new Error(t("La photo est trop volumineuse."));
    try {
      atob(value.slice(value.indexOf(",") + 1));
    } catch {
      throw new Error(t("Photo invalide."));
    }
    return value;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(t("Indiquez un lien d’image HTTPS valide."));
  }
  if (url.protocol !== "https:" || url.username || url.password || value.length > 2048)
    throw new Error(t("Indiquez un lien d’image HTTPS valide."));
  return url.href;
}
export const homeLocation = parseHomeWeatherLocation;
/** Unknown fields and malformed saved data stay visible errors rather than being overwritten. */
export function parseHomeSettings(raw: unknown): HomeSettings {
  const row = raw as Omit<HomeSettings, "layout"> & { layout: { id: string; visible: boolean }[] };
  const invalid = () => new Error(t("Réglages de l’accueil invalides."));
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    row.version !== 1 ||
    Object.keys(row).some(
      (k) =>
        ![
          "version",
          "layout",
          "limits",
          "avatarUrl",
          "avatarInstrument",
          "location",
          "randomKind",
        ].includes(k),
    ) ||
    (row.randomKind !== undefined && !homeRandomKinds.includes(row.randomKind)) ||
    (row.avatarInstrument !== undefined &&
      (!isHomeAvatarInstrument(row.avatarInstrument) || row.avatarUrl !== undefined)) ||
    !Array.isArray(row.layout) ||
    row.layout.length > homeWidgets.length + 1 ||
    !row.limits ||
    Object.keys(row.limits).some((k) => !["albums", "tracks", "artists"].includes(k)) ||
    ![5, 10, 20, 25, 50, 100].includes(row.limits.albums) ||
    ![5, 10, 25, 50, 100].includes(row.limits.tracks) ||
    ![5, 10, 20, 25, 50, 100].includes(row.limits.artists) ||
    new Set(row.layout.map((v) => v?.id)).size !== row.layout.length
  )
    throw invalid();
  for (const item of row.layout) {
    if (
      !item ||
      Object.keys(item).some((k) => !["id", "visible"].includes(k)) ||
      (!homeWidgets.some((v) => v.id === item.id) && item.id !== "alarms") ||
      typeof item.visible !== "boolean"
    )
      throw invalid();
  }
  // Retire only the old presentation entry; alarm records live in their separate owner store.
  const layout = row.layout.filter((item): item is HomeWidgetLayout => item.id !== "alarms");
  // Migrate only the original untouched order; explicitly arranged profiles keep their order and visibility.
  const originalDefault = [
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
  ];
  const topFirstDefault = [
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
  ];
  const identityFirstDefault = [
    "profile",
    "clock",
    "weather",
    "lastAlbum",
    "completedAlbums",
    "listeningTime",
    "personalSummary",
    "weeklyListening",
    "topArtists",
    "topAlbums",
    "topTracks",
    "radios",
    "podcasts",
    "genres",
  ];
  const currentDefault = homeWidgets
    .filter((row) => row.defaultVisible !== false)
    .map(({ id }) => id);
  const beforeConcerts = currentDefault.filter((id) => id !== "concerts");
  const previousDefault = beforeConcerts
    .filter((id) => id !== "weeklyListening")
    .flatMap((id) => (id === "personalSummary" ? [id, "weeklyListening"] : [id]));
  const previousTrophiesDefault = previousDefault
    .filter((id) => id !== "achievements")
    .flatMap((id) => (id === "personalSummary" ? [id, "achievements"] : [id]));
  const previousWithoutEvents = previousTrophiesDefault.filter((id) => id !== "events");
  const retainedLayout = [
    currentDefault,
    beforeConcerts,
    previousDefault,
    previousTrophiesDefault,
    originalDefault,
    topFirstDefault,
    identityFirstDefault,
    previousWithoutEvents,
    previousWithoutEvents.flatMap((id) => (id === "topArtists" ? ["events", id] : [id])),
    [...previousWithoutEvents, "events"],
  ]
    .flatMap((previous) => {
      const withoutTrophies = previous.filter((id) => id !== "achievements");
      return [
        previous,
        withoutTrophies,
        ...(previous.indexOf("events") > 3 ? [[...withoutTrophies, "achievements"]] : []),
      ];
    })
    .some(
      (previous) =>
        layout.length === previous.length &&
        layout.every((item, index) => item.id === previous[index]),
    )
    ? homeWidgets.map(({ id, defaultVisible }) => ({
        id,
        visible: layout.find((item) => item.id === id)?.visible ?? defaultVisible !== false,
      }))
    : layout;
  const trophiesAt = retainedLayout.findIndex((item) => item.id === "achievements");
  if (trophiesAt >= 0 && !retainedLayout.some((item) => item.id === "concerts"))
    retainedLayout.splice(trophiesAt, 0, { id: "concerts", visible: true });
  const next: HomeSettings = {
    randomKind: row.randomKind ?? "album",
    version: 1,
    layout: [
      ...retainedLayout.map((v) => ({ ...v })),
      ...homeWidgets
        .filter((v) => !retainedLayout.some((held) => held.id === v.id))
        .map(({ id, defaultVisible }) => ({ id, visible: defaultVisible !== false })),
    ],
    limits: {
      ...row.limits,
      albums: Number(row.limits.albums) === 20 ? 25 : row.limits.albums,
      artists: Number(row.limits.artists) === 20 ? 25 : row.limits.artists,
    },
    ...(row.avatarUrl === undefined ? {} : { avatarUrl: homeAvatarUrl(row.avatarUrl) }),
    ...(row.avatarInstrument === undefined ? {} : { avatarInstrument: row.avatarInstrument }),
    ...(row.location === undefined ? {} : { location: homeLocation(row.location) }),
  };
  if (new TextEncoder().encode(JSON.stringify(next)).byteLength > 8192) throw invalid();
  return next;
}
