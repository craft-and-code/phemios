import { PersonalSelectionPage } from "./PersonalSelectionPage";
/** Notes use the shared personal selection with their own star bounds and retained controls. */
export function RatedPage(props: { query: string }) {
  return <PersonalSelectionPage mode="ratings" query={props.query} />;
}
