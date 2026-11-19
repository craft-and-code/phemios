import { createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import { t } from "../../i18n";
import { Feedback } from "../Feedback";
import { ResourceView } from "./ResourceView";
import type { HomeDashboardProps, HomeWeather } from "./types";
/** A bounded decorative scene animates only host-provided conditions; it requests neither weather nor location. */
function WeatherScene(props: { weather: HomeWeather }) {
  const [running, setRunning] = createSignal(false);
  let scene!: HTMLDivElement;
  onMount(() => {
    let visible = false;
    const update = () => setRunning(visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      update();
    });
    observer.observe(scene);
    document.addEventListener("visibilitychange", update);
    onCleanup(() => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    });
  });
  return (
    <div
      ref={(element) => {
        scene = element;
      }}
      class={`home-weather-scene home-weather-${props.weather.kind}`}
      classList={{ "home-weather-paused": !running(), "is-night": props.weather.day === false }}
      aria-hidden="true"
    >
      <div class="home-weather-orb" />
      <div class="home-weather-cloud home-weather-cloud-back" />
      <div class="home-weather-cloud" />
      <div class="home-weather-fog-bands" />
      <div class="home-weather-particles">
        <For each={Array.from({ length: 12 }, (_, i) => i)}>
          {(index) => <i style={{ "--weather-particle": index }} />}
        </For>
      </div>
    </div>
  );
}
/** City and optional geolocation are explicit host callbacks, never implicit effects. */
export function WeatherWidget(props: { host: HomeDashboardProps }) {
  return (
    <div class="home-weather">
      <ResourceView resource={props.host.data.weather}>
        {(weather) => (
          <>
            <WeatherScene weather={weather()} />
            <div class="home-weather-copy">
              <strong class="home-weather-temperature">{weather().temperature}</strong>
              <h3>{weather().location}</h3>
              <p>{weather().description}</p>
              <Show when={weather().detail}>
                <small>{weather().detail}</small>
              </Show>
            </div>
          </>
        )}
      </ResourceView>
      <Show
        when={
          props.host.data.weather.status === "ready" &&
          props.host.data.weather.value?.forecast?.length
        }
      >
        <div class="home-weather-forecast" role="list" aria-label={t("Prévisions sur sept jours")}>
          <Index each={props.host.data.weather.value?.forecast}>
            {(day) => (
              <div role="listitem" title={`${day().label} · ${day().minimum} / ${day().maximum}`}>
                <span>{day().label}</span>
                <strong>{day().maximum.replace(/\s*°C$/u, "°")}</strong>
                <small>{day().minimum.replace(/\s*°C$/u, "°")}</small>
              </div>
            )}
          </Index>
        </div>
      </Show>
      <div class="home-weather-actions">
        <Button
          icon={<Icon name="settings" />}
          disabled={props.host.busy}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            props.host.onWeatherConfigure();
          }}
        >
          {t("Choisir une ville")}
        </Button>
        <Show when={props.host.onWeatherLocate}>
          <Button
            icon={<Icon name="location" />}
            busy={props.host.weatherLocating}
            disabled={props.host.busy}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              props.host.onWeatherLocate?.();
            }}
          >
            {t("Ma position")}
          </Button>
        </Show>
      </div>
      <Feedback error persistent message={props.host.weatherLocationError ?? ""} />
      <p class="home-weather-attribution">
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
          Open-Meteo
        </a>{" "}
        ·{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">
          GeoNames
        </a>
      </p>
    </div>
  );
}
