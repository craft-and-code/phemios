import { PersonalSelectionPage } from "./PersonalSelectionPage";
/** Favourites show directly loved artists, albums, tracks and collections. */
export function FavouritesPage(props: { query: string; onNavigate: (hash: string) => void }) {
  return (
    <PersonalSelectionPage mode="favourites" query={props.query} onNavigate={props.onNavigate} />
  );
}
