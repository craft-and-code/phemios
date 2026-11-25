import { IconButton } from "../../packages/ui/IconButton";
import { StationLogo } from "./StationLogo";
import { Feedback } from "./Feedback";
import { For, Show } from "solid-js";
import { t, countryName } from "../i18n";
import { Icon } from "./Icon";
import type { Station } from "../radio/directory";
import { createRadioDialTransport } from "../radio/dial-transport";
import type { createAccountRadioFavourites } from "../radio/account-favourites";
/** Saved stations play by UUID without searching the directory first. */
export function RadioFavourites(props: {
  favourites: Pick<
    ReturnType<typeof createAccountRadioFavourites>,
    "error" | "stations" | "toggle"
  >;
  radio: Parameters<typeof createRadioDialTransport>[1];
  onInspect?: ((station: Station) => void) | undefined;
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
            {(station) => {
              const transport = createRadioDialTransport(
                () => station,
                props.radio,
                () => props.radio.status() === "connecting",
              );
              const action = () =>
                transport.stopping() ? t("Arrêter la radio") : t("Écouter {0}", station.name);
              return (
                <li>
                  <button
                    type="button"
                    class="radio-station"
                    disabled={!props.onInspect && transport.disabled()}
                    onClick={() =>
                      props.onInspect ? props.onInspect(station) : transport.activate()
                    }
                    aria-label={props.onInspect ? t("Voir la radio {0}", station.name) : action()}
                  >
                    <StationLogo uuid={station.uuid} image={station.image} load={props.loadLogo} />
                    <span>
                      <strong>{station.name}</strong>
                      <small>{countryName(station.countryCode, station.country)}</small>
                    </span>
                  </button>
                  <div class="radio-favourite-actions">
                    <IconButton
                      type="button"
                      class="icon-button quiet radio-favourite"
                      aria-pressed="true"
                      label={t("Retirer {0} des radios favorites", station.name)}
                      disabled={!props.writable}
                      onClick={() => void props.favourites.toggle(station)}
                      icon={<Icon name="heart" />}
                    />
                    <Show when={props.onInspect}>
                      <IconButton
                        type="button"
                        class="icon-button quiet"
                        classList={{ "radio-favourite-stop": transport.stopping() }}
                        disabled={transport.disabled()}
                        label={action()}
                        onClick={transport.activate}
                        icon={<Icon name={transport.stopping() ? "stop" : "play"} />}
                      />
                    </Show>
                  </div>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </section>
  );
}
