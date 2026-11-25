import type { HomeWidgetId } from "./types";
/** One registry supplies the dashboard, its visibility controls and host preference migration. */
export const homeWidgets: readonly {
  id: HomeWidgetId;
  title: string;
  icon: string;
  defaultVisible?: boolean;
}[] = [
  { id: "profile", title: "Mon espace", icon: "user" },
  { id: "clock", title: "Horloge", icon: "history" },
  { id: "weather", title: "Météo", icon: "globe" },
  { id: "events", title: "Mes évènements", icon: "calendar" },
  { id: "lastAlbum", title: "Dernier album écouté", icon: "history" },
  { id: "completedAlbums", title: "Albums écoutés en entier", icon: "check" },
  { id: "listeningTime", title: "Temps d’écoute cumulé", icon: "volume" },
  { id: "weeklyListening", title: "Mes sept derniers jours", icon: "stats" },
  { id: "personalSummary", title: "Ma collection", icon: "library" },
  { id: "topArtists", title: "Artistes les plus écoutés", icon: "users" },
  { id: "topAlbums", title: "Albums les plus écoutés", icon: "disc" },
  { id: "topTracks", title: "Pistes les plus écoutées", icon: "note" },
  { id: "genres", title: "Mes genres musicaux", icon: "genres" },
  { id: "radios", title: "Mes radios", icon: "radio" },
  { id: "podcasts", title: "Podcasts les plus écoutés", icon: "podcast" },
  { id: "randomPlayback", title: "Lecture au hasard", icon: "dice", defaultVisible: false },
  { id: "subscriptions", title: "Mes Podcasts", icon: "subscriptions", defaultVisible: false },
  { id: "recentAlbums", title: "Derniers albums ajoutés", icon: "recent", defaultVisible: false },
  { id: "concerts", title: "Concerts", icon: "concerts" },
  { id: "achievements", title: "Trophées", icon: "trophy" },
];
