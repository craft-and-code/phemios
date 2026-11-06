import type { JSX, ComponentProps } from "solid-js";
import { ArtistFactsCard } from "./ArtistFactsCard";
/** Biography and source card share one responsive introduction, above bounded discographies. */
export function ArtistOverview(
  props: ComponentProps<typeof ArtistFactsCard> & { children: JSX.Element },
) {
  return (
    <div class="artist-introduction">
      <div class="artist-introduction-main">{props.children}</div>
      <ArtistFactsCard
        activity={props.activity}
        country={props.country}
        countryCode={props.countryCode}
        loadCountries={props.loadCountries}
        onCountry={props.onCountry}
      />
    </div>
  );
}
