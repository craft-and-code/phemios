import { StationLogo } from "./StationLogo";
import { Feedback } from "./Feedback";
import { For, Show } from "solid-js";
import { t, countryName } from "../i18n";
import { Icon } from "./Icon";
import type { Station } from "../radio/directory";
import type { createAccountRadioFavourites } from "../radio/account-favourites";
/** Saved stations play by UUID without searching the directory first. */
export function RadioFavourites(props: {
  favourites: Pick<
    ReturnType<typeof createAccountRadioFavourites>,
    "error" | "stations" | "toggle"
  >;
  play: (station: Station) => void;
  onInspect?: ((station: Station) => void) | undefined;
  busy: boolean;
  loadLogo?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
  writable: boolean;
}) {
  return (
    <section class="radio-favourites">
      <h2>{t("Radios favorites")}</h2>
      <Show when={props.favourites.error()}>
        <Feedback error persistent message={props.favourites.error()} />
      </Show>
      <Show
        when={props.favourites.stations().length}
        fallback={<p class="muted">{t("Utilisez le cœur d’une station pour la retrouver ici.")}</p>}
      >
        <ul class="radio-stations">
          <For each={props.favourites.stations()}>
            {(station) => (
              <li>
                <button
                  type="button"
                  class="radio-station"
                  disabled={props.busy}
                  onClick={() => (props.onInspect ? props.onInspect(station) : props.play(station))}
                  aria-label={
                    props.onInspect
                      ? t("Voir la radio {0}", station.name)
                      : t("Écouter {0}", station.name)
                  }
                >
                  <StationLogo uuid={station.uuid} image={station.image} load={props.loadLogo} />
                  <span>
                    <strong>{station.name}</strong>
                    <small>{countryName(station.countryCode, station.country)}</small>
                  </span>
                </button>
                <div class="radio-favourite-actions">
                  <button
                    type="button"
                    class="icon-button quiet radio-favourite"
                    aria-pressed="true"
                    aria-label={t("Retirer {0} des radios favorites", station.name)}
                    disabled={!props.writable}
                    onClick={() => void props.favourites.toggle(station)}
                  >
                    <Icon name="heart" />
                  </button>
                  <Show when={props.onInspect}>
                    <button
                      type="button"
                      class="icon-button quiet"
                      disabled={props.busy}
                      aria-label={t("Écouter {0}", station.name)}
                      onClick={() => props.play(station)}
                    >
                      <Icon name="play" />
                    </button>
                  </Show>
                </div>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}
