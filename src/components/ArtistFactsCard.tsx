import { Show } from "solid-js";
import { t, countryName, locale } from "../i18n";
import { artistDateLabels, artistTypeLabel, type ArtistActivity } from "../library/artist-activity";
import { sourceLink } from "../library/server";
import type { Country } from "../geography/projection";
import { CountryGlobe } from "./CountryGlobe";
import { ArtistActivityView } from "./ArtistActivityView";
/** Attributed facts already retained by Aède, with the shared globe in fixed reading mode. */
export function ArtistFactsCard(props: {
  activity?: ArtistActivity | undefined;
  country: string | null;
  countryCode?: string | undefined;
  loadCountries?: (() => Promise<readonly Country[]>) | undefined;
  onCountry?: ((country: string) => void) | undefined;
}) {
  const labels = () => artistDateLabels(props.activity?.kind);
  const country = () =>
    countryName(props.countryCode, props.country ?? props.countryCode ?? t("Origine inconnue"));
  const website = () =>
    props.activity?.homepage ? sourceLink(props.activity.homepage) : undefined;
  return (
    <aside class="artist-facts-card" aria-label={t("Fiche de l’artiste")}>
      <header>
        <h2>{t("Fiche de l’artiste")}</h2>
        <ArtistActivityView activity={props.activity} />
      </header>
      <Show when={props.countryCode || props.country}>
        <CountryGlobe
          readonly
          focus={props.countryCode ?? props.country ?? undefined}
          artists={[]}
          selected={[props.countryCode ?? props.country]}
          onSelect={() => {}}
          loadCountries={props.loadCountries}
        />
      </Show>
      <dl>
        <div>
          <dt>{t("Pays")}</dt>
          <dd>
            <Show when={props.country && props.onCountry} fallback={country()}>
              <button
                class="metadata-link"
                onClick={() => props.country && props.onCountry?.(props.country)}
              >
                {country()}
              </button>
            </Show>
          </dd>
        </div>
        <div>
          <dt>{t("Type")}</dt>
          <dd>{artistTypeLabel(props.activity?.kind)}</dd>
        </div>
        <div>
          <dt>{labels()[0]}</dt>
          <dd>{props.activity?.began ?? t("Non renseigné")}</dd>
        </div>
        <div>
          <dt>{labels()[1]}</dt>
          <dd>{props.activity?.ended ?? t("Non renseigné")}</dd>
        </div>
        <Show when={website()}>
          {(url) => (
            <div>
              <dt>{t("Site Internet")}</dt>
              <dd>
                <a href={url()} target="_blank" rel="noreferrer">
                  {new URL(url()).hostname}
                </a>
              </dd>
            </div>
          )}
        </Show>
      </dl>
      <Show
        when={props.activity}
        fallback={
          <small class="muted">
            {t("Ces informations nécessitent Aède à jour et une synchronisation du catalogue.")}
          </small>
        }
      >
        {(activity) => (
          <small class="muted">
            MusicBrainz ·{" "}
            {activity().fetchedAt
              ? new Date(activity().fetchedAt * 1000).toLocaleDateString(locale())
              : t("Date inconnue")}
          </small>
        )}
      </Show>
    </aside>
  );
}
