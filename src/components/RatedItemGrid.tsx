import type { PersonalItem } from "../library/personal-items";
import { PersonalItemGrid, type PersonalItemGridProps } from "./PersonalItemGrid";
import { RatingSummary } from "./RatingSummary";
export type RatedItem = PersonalItem;
/** Ratings add their summary to the same card renderer as favourites. */
export function RatedItemGrid(props: Omit<PersonalItemGridProps, "summary">) {
  return (
    <PersonalItemGrid
      {...props}
      summary={(item) => <RatingSummary kind={item.kind} value={item.rating} />}
    />
  );
}
