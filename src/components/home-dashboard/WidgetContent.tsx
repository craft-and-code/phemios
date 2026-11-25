import { RecentAlbums } from "./RecentAlbums";
import { RandomPlayback } from "./RandomPlayback";
import { AchievementGrid } from "../AchievementGrid";
import { EventsWidget } from "./EventsWidget";
import { StatValue } from "../StatValue";
import { Index, Match, Show, Switch } from "solid-js";
import { ChoiceSelect } from "../../../packages/ui/ChoiceSelect";
import { t } from "../../i18n";
import type { HomeDashboardProps, HomeWidgetId, HomeDashboardLimits } from "./types";
import { ProfileWidget } from "./ProfileWidget";
import { HomeClock } from "./HomeClock";
import { WeatherWidget } from "./WeatherWidget";
import { WeeklyChart } from "./WeeklyChart";
import { ResourceView } from "./ResourceView";
import { MediaList } from "./MediaList";
/** Limits change presentation preferences only; ranking and measurements are prepared by the host. */
export function WidgetLimit(props: { id: HomeWidgetId; host: HomeDashboardProps }) {
  const key = (): keyof HomeDashboardLimits | undefined =>
    props.id === "topAlbums"
      ? "albums"
      : props.id === "topTracks"
        ? "tracks"
        : props.id === "topArtists"
          ? "artists"
          : undefined;
  const options = () => [5, 10, 25, 50, 100];
  return (
    <Show when={key()}>
      {(held) => (
        <ChoiceSelect
          value={props.host.limits[held()]}
          label={
            held() === "albums"
              ? t("Nombre d’albums affichés")
              : held() === "artists"
                ? t("Nombre d’artistes affichés")
                : t("Nombre de pistes affichées")
          }
          options={options().map((value) => ({
            value: String(value),
            label: t("Top {0}", value),
            disabled: value > (props.host.topMaximum?.[held()] ?? 100),
          }))}
          disabled={!!props.host.busy}
          onChange={(value) =>
            props.host.onLimitsChange({ ...props.host.limits, [held()]: Number(value) })
          }
        />
      )}
    </Show>
  );
}
/** Each widget renders exactly its prepared resource; missing history never borrows another widget's facts. */
export function WidgetContent(props: { id: HomeWidgetId; host: HomeDashboardProps }) {
  const listKey = ():
    "topAlbums" | "topTracks" | "topArtists" | "radios" | "podcasts" | "genres" | undefined =>
    props.id === "topAlbums"
      ? "topAlbums"
      : props.id === "topTracks"
        ? "topTracks"
        : props.id === "topArtists"
          ? "topArtists"
          : props.id === "radios"
            ? "radios"
            : props.id === "podcasts"
              ? "podcasts"
              : props.id === "genres"
                ? "genres"
                : undefined;
  const limit = () =>
    props.id === "topAlbums"
      ? props.host.limits.albums
      : props.id === "topTracks"
        ? props.host.limits.tracks
        : props.id === "topArtists"
          ? props.host.limits.artists
          : undefined;
  const metricKey = (): "completedAlbums" | "listeningTime" | undefined =>
    props.id === "completedAlbums"
      ? "completedAlbums"
      : props.id === "listeningTime"
        ? "listeningTime"
        : undefined;
  return (
    <Switch>
      <Match when={props.id === "randomPlayback"}>
        <RandomPlayback host={props.host} />
      </Match>
      <Match when={props.id === "subscriptions" || props.id === "recentAlbums"}>
        <ResourceView
          resource={
            (props.id === "subscriptions"
              ? props.host.data.subscriptions
              : props.host.data.recentAlbums) ?? { status: "unavailable" }
          }
        >
          {(items) => (
            <Show
              when={items().length}
              fallback={
                <p class="home-empty">
                  {props.id === "subscriptions"
                    ? t("Aucun abonnement podcast.")
                    : t("Aucun album ajouté.")}
                </p>
              }
            >
              <Show
                when={props.id === "recentAlbums"}
                fallback={<MediaList items={items().slice(0, 3)} actions={props.host} />}
              >
                <RecentAlbums items={items()} host={props.host} />
              </Show>
            </Show>
          )}
        </ResourceView>
      </Match>
      <Match when={props.id === "events"}>
        <EventsWidget host={props.host} />
      </Match>
      <Match when={props.id === "concerts"}>{props.host.renderConcerts?.()}</Match>
      <Match when={props.id === "achievements"}>
        <ResourceView
          resource={
            props.host.data.achievements ?? {
              status: "unavailable",
              message: t("Connectez-vous pour afficher vos trophées."),
            }
          }
        >
          {(value) => (
            <>
              <p class="home-achievement-count">
                {t("{0} / {1} dévoilés", value().unlocked, value().total)}
              </p>
              <AchievementGrid items={value().items} compact />
            </>
          )}
        </ResourceView>
      </Match>
      <Match when={props.id === "personalSummary"}>
        <ResourceView resource={props.host.data.personalSummary}>
          {(items) => (
            <Show
              when={items().length}
              fallback={<p class="home-empty">{t("Aucune donnée personnelle enregistrée.")}</p>}
            >
              <div class="stat-tiles home-summary">
                <Index each={items()}>
                  {(item) => (
                    <div>
                      <span>{item().label}</span>
                      <StatValue value={item().value} />
                      <Show when={item().detail}>
                        <small>{item().detail}</small>
                      </Show>
                    </div>
                  )}
                </Index>
              </div>
            </Show>
          )}
        </ResourceView>
      </Match>
      <Match when={props.id === "profile"}>
        <ProfileWidget host={props.host} />
      </Match>
      <Match when={props.id === "clock"}>
        <HomeClock now={props.host.clockNow} holidayCountry={props.host.holidayCountry} />
      </Match>
      <Match when={props.id === "weather"}>
        <WeatherWidget host={props.host} />
      </Match>
      <Match when={props.id === "weeklyListening"}>
        <ResourceView resource={props.host.data.weeklyListening}>
          {(days) => <WeeklyChart days={days()} />}
        </ResourceView>
      </Match>
      <Match when={props.id === "lastAlbum"}>
        <div class="home-latest-editions">
          <ResourceView resource={props.host.data.lastAlbum}>
            {(item) => (
              <Show
                when={item()}
                fallback={<p class="home-empty">{t("Aucun album écouté pour le moment.")}</p>}
              >
                {(row) => <MediaList items={[row()]} actions={props.host} />}
              </Show>
            )}
          </ResourceView>
          <Show when={props.host.data.lastCompilation}>
            {(resource) => (
              <section class="home-latest-compilation">
                <h3>{t("Dernière compilation écoutée")}</h3>
                <ResourceView resource={resource()}>
                  {(item) => (
                    <Show
                      when={item()}
                      fallback={
                        <p class="home-empty">{t("Aucune compilation écoutée pour le moment.")}</p>
                      }
                    >
                      {(row) => <MediaList items={[row()]} actions={props.host} />}
                    </Show>
                  )}
                </ResourceView>
              </section>
            )}
          </Show>
        </div>
      </Match>
      <Match when={listKey()}>
        {(key) => (
          <ResourceView resource={props.host.data[key()]}>
            {(items) => (
              <MediaList
                items={items()}
                actions={props.host}
                limit={limit()}
                ranked={props.id.startsWith("top")}
              />
            )}
          </ResourceView>
        )}
      </Match>
      <Match when={metricKey()}>
        {(key) => (
          <ResourceView resource={props.host.data[key()]}>
            {(metric) => (
              <div class="home-metric">
                <strong>{metric().value}</strong>
                <Show when={metric().detail}>
                  <p>{metric().detail}</p>
                </Show>
                <Show when={metric().secondary}>
                  {(secondary) => (
                    <section class="home-secondary-metric">
                      <h3>{secondary().label}</h3>
                      <strong>{secondary().value}</strong>
                      <Show when={secondary().detail}>
                        <p>{secondary().detail}</p>
                      </Show>
                    </section>
                  )}
                </Show>
                <Show when={metric().items?.length}>
                  <MediaList items={metric().items!} limit={3} actions={props.host} />
                </Show>
              </div>
            )}
          </ResourceView>
        )}
      </Match>
    </Switch>
  );
}
