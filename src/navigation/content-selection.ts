import type { Route, Section } from "./routes";
const fixedTextSections = new Set<Section>([
  "artists",
  "albums",
  "tracks",
  "boxsets",
  "compilations",
  "countries",
  "genres",
  "composers",
  "labels",
  "moods",
  "favourites",
  "rated",
  "tags",
  "collections",
  "history",
  "playlists",
  "radio",
  "podcasts",
  "streaming",
  "cd",
  "concerts",
  "players",
  "home",
  "relations",
  "search",
]);
/** Catalogue/action surfaces suppress static text; readers and diagnostic tools keep selection. */
export function suppressContentSelection(route: Route): boolean {
  return (
    route.kind !== "not-found" && (route.kind !== "section" || fixedTextSections.has(route.section))
  );
}
