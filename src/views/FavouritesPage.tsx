import { PersonalSelectionPage } from "./PersonalSelectionPage";
/** Favourites retain the existing album selection and add artists plus explicitly loved tracks. */
export function FavouritesPage(props: { query: string }) {
  return <PersonalSelectionPage mode="favourites" query={props.query} />;
}
