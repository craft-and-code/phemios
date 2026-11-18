import { createSignal } from "solid-js";
import { ChoiceChips } from "./ChoiceChips";
import { t, countryName } from "../i18n";
import type { Country } from "../geography/projection";
import type { Artist } from "../library/types";
import { CountryGlobe } from "./CountryGlobe";

/** Keep the globe and keyboard country choices independent from the changing result list. */
export function CountryExplorer(props: {
  /** Local geometry injection makes isolated presentation independent of asset serving. */
  loadCountries?: (() => Promise<readonly Country[]>) | undefined;
  artists: readonly Pick<Artist, "country" | "countryCode">[];
  selected: readonly (string | null)[];
  onSelect: (country: string | null | undefined, additive?: boolean) => void;
}) {
  const [focus, setFocus] = createSignal<string | undefined>(undefined, { equals: false });
  const select = (country: string | null | undefined, additive = false) => {
    if (country && (!additive || !props.selected.includes(country)))
      setFocus(props.artists.find((artist) => artist.country === country)?.countryCode ?? country);
    props.onSelect(country, additive);
  };
  return (
    <aside class="country-exploration" aria-label={t("Exploration des pays")}>
      <CountryGlobe
        helpInitiallyOpen
        reserveHelpSpace
        controlsInCaption
        loadCountries={props.loadCountries}
        artists={props.artists}
        selected={props.selected}
        focus={focus()}
        onSelect={select}
      />
      <ChoiceChips
        label={t("Pays d’origine")}
        selected={props.selected}
        onSelect={select}
        choices={[...new Set(props.artists.map((artist) => artist.country))].map((country) => ({
          id: country,
          label: countryName(
            props.artists.find((artist) => artist.country === country)?.countryCode,
            country,
          ),
        }))}
      />
    </aside>
  );
}
