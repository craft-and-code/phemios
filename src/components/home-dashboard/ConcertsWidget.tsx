import { createSignal, For, Show } from "solid-js";
import { isNative } from "../../platform/desktop";
import { t } from "../../i18n";
import { ActionButton } from "../ActionButton";
import { Feedback } from "../Feedback";
import type { HomeWeatherLocation } from "../../home/weather-location";
import { concertSources, createNearbyConcerts } from "../../concerts/nearby";
import { ConcertColumns } from "./ConcertColumns";

/** Render independent provider outcomes; the city picker is shared with Home weather. */
export function ConcertsWidget(props: {
  location?: HomeWeatherLocation | undefined;
  onChooseCity: () => void;
}) {
  const [searched, setSearched] = createSignal<HomeWeatherLocation>();
  const sources = concertSources.map((provider) =>
    createNearbyConcerts(provider, () => {
      const location = props.location;
      const admitted = searched();
      return location &&
        admitted?.latitude === location.latitude &&
        admitted.longitude === location.longitude
        ? location
        : undefined;
    }),
  );
  const configured = () => sources.filter((source) => source.ready());
  return (
    <div class="home-concerts">
      <Show
        when={isNative()}
        fallback={
          <p class="home-empty">
            {t("Les concerts à proximité sont disponibles dans l’application de bureau.")}
          </p>
        }
      >
        <Show
          when={configured().length}
          fallback={
            <Show when={!sources.some((source) => source.checking())}>
              <p class="home-empty">
                {t("Configurez JamBase ou Ticketmaster pour voir les concerts près de chez vous.")}
              </p>
              <a class="phemios-button" href="#/settings/services">
                {t("Configurer les sources de concerts")}
              </a>
            </Show>
          }
        >
          <div class="home-concert-location">
            <Show
              when={props.location}
              fallback={
                <p class="home-empty">
                  {t("Choisissez une ville pour rechercher les concerts à proximité.")}
                </p>
              }
            >
              {(city) => <p class="home-empty">{t("À moins de 75 km de {0}", city().name)}</p>}
            </Show>
            <ActionButton type="button" icon="globe" onClick={props.onChooseCity}>
              {t("Choisir une ville")}
            </ActionButton>
          </div>
          <Show when={props.location}>
            {(city) => (
              <Show
                when={
                  searched()?.latitude === city().latitude &&
                  searched()?.longitude === city().longitude
                }
                fallback={
                  <ActionButton type="button" icon="concerts" onClick={() => setSearched(city())}>
                    {t("Afficher les concerts à proximité")}
                  </ActionButton>
                }
              >
                <ConcertColumns sources={configured()} />
              </Show>
            )}
          </Show>
        </Show>
        <For each={sources.filter((source) => !source.ready() && !!source.error())}>
          {(source) => <Feedback error persistent message={source.error()} />}
        </For>
      </Show>
    </div>
  );
}
