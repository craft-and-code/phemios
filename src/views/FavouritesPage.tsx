import { PersonalSelectionPage } from "./PersonalSelectionPage";
/** Favourites show only directly loved artists, albums and tracks. */
export function FavouritesPage(props: { query: string }) {
  return <PersonalSelectionPage mode="favourites" query={props.query} />;
}
