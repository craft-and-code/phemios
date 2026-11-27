import type {
  HomeDashboardData,
  HomeMediaItem,
  HomeWidgetLayout,
} from "../../../src/components/home-dashboard/types";
import { homeWidgets } from "../../../src/components/home-dashboard/widgets";
/** Fictional prepared dashboard facts: no real account, filesystem, clock, network or listening calculation. */
const artwork = (index: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="${["#b6bd9b", "#547178", "#ab8670", "#777d9f"][index % 4]}"/><circle cx="${55 + (index % 3) * 15}" cy="78" r="46" fill="#161a20" opacity=".65"/><circle cx="82" cy="78" r="20" fill="#d8f36a" opacity=".75"/></svg>`)}`;
export const homeItems = (kind: HomeMediaItem["kind"], count: number): HomeMediaItem[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${kind === "album" ? "release" : kind}:${i}`,
    kind,
    title: `${kind === "artist" ? "Artiste" : kind === "track" ? "Titre" : "Album"} ${i + 1}`,
    subtitle: i % 2 ? "Orchestre des Dunes" : "Atelier des Ondes",
    image: artwork(i),
    value: `${40 - i} écoutes`,
  }));
export const homeLayout: HomeWidgetLayout[] = homeWidgets.map((row) => ({
  id: row.id,
  visible: row.defaultVisible !== false,
}));
export const homeData: HomeDashboardData = {
  achievements: {
    status: "ready",
    value: {
      total: 8,
      unlocked: 2,
      items: [
        {
          slot: 0,
          unlocked_at: 1700000000,
          icon: "disc",
          title: { fr: "Première écoute", en: "First listen" },
          description: { fr: "Un album découvert.", en: "An album discovered." },
        },
        {
          slot: 1,
          unlocked_at: 1700000000,
          icon: "users",
          title: { fr: "Explorateur", en: "Explorer" },
          description: { fr: "De nouveaux artistes.", en: "New artists." },
        },
        ...Array.from({ length: 6 }, (_, i) => ({ slot: i + 2, unlocked_at: null })),
      ],
    },
  },
  personalSummary: {
    status: "ready",
    value: [
      { label: "Artistes favoris", value: "8" },
      { label: "Albums favoris", value: "32" },
      { label: "Pistes favorites", value: "64" },
      { label: "Radios favorites", value: "4" },
      { label: "Collections favorites", value: "2" },
      { label: "Collections", value: "6" },
      { label: "Listes de lecture M3U", value: "9" },
      { label: "Pistes écoutées", value: "148" },
    ],
  },
  topAlbums: { status: "ready", value: homeItems("album", 30) },
  topTracks: { status: "ready", value: homeItems("track", 10) },
  topArtists: { status: "ready", value: homeItems("artist", 20) },
  lastAlbum: {
    status: "ready",
    value: {
      ...homeItems("album", 1)[0]!,
      title: "Horizons",
      subtitle: "Atelier des Ondes",
      value: "Dernière écoute",
    },
  },
  completedAlbums: {
    status: "ready",
    value: {
      value: "42",
      detail: "Complétion cumulée entre plusieurs sessions.",
      items: homeItems("album", 3).map((item) => ({
        ...item,
        subtitle: "Dernière piste terminée : 10 nov. 2026",
        value: undefined,
      })),
    },
  },
  listeningTime: {
    status: "ready",
    value: { value: "128 h 42", detail: "Durée confirmée depuis le début du suivi." },
  },
  weeklyListening: {
    status: "ready",
    value: [
      { label: "Mer.", amount: 25 * 60_000, valueLabel: "25 min" },
      { label: "Jeu.", amount: 75 * 60_000, valueLabel: "1 h 15" },
      { label: "Ven.", amount: 0, valueLabel: "0 min" },
      { label: "Sam.", valueLabel: "Inconnue" },
      { label: "Dim.", amount: 110 * 60_000, valueLabel: "1 h 50" },
      { label: "Lun.", amount: 40 * 60_000, valueLabel: "40 min" },
      { label: "Mar.", amount: 90 * 60_000, valueLabel: "1 h 30" },
    ],
  },
  radios: {
    status: "ready",
    value: [
      {
        id: "radio:one",
        kind: "radio",
        title: "Radio des Horizons",
        subtitle: "Jazz · France",
        value: "2 h 16",
      },
    ],
  },
  podcasts: {
    status: "ready",
    value: [
      {
        id: "podcast:one",
        kind: "podcast",
        title: "Les histoires du son",
        subtitle: "Épisode 12",
        value: "42 min",
      },
    ],
  },
  genres: {
    status: "ready",
    value: [
      { id: "genre:jazz", kind: "genre", title: "Jazz", value: "48 %" },
      { id: "genre:classical", kind: "genre", title: "Classique", value: "32 %" },
      { id: "genre:ambient", kind: "genre", title: "Ambient", value: "20 %" },
    ],
  },
  weather: {
    status: "ready",
    value: {
      location: "Paris",
      temperature: "18 °C",
      description: "Partiellement nuageux",
      kind: "clouds",
      forecast: [
        { label: "Mer.", maximum: "19 °C", minimum: "11 °C", kind: "clouds" },
        { label: "Jeu.", maximum: "16 °C", minimum: "10 °C", kind: "rain" },
        { label: "Ven.", maximum: "17 °C", minimum: "9 °C", kind: "clear" },
        { label: "Sam.", maximum: "16 °C", minimum: "8 °C", kind: "clouds" },
        { label: "Dim.", maximum: "15 °C", minimum: "7 °C", kind: "clear" },
        { label: "Lun.", maximum: "14 °C", minimum: "6 °C", kind: "rain" },
        { label: "Mar.", maximum: "13 °C", minimum: "5 °C", kind: "clouds" },
      ],
    },
  },
};
