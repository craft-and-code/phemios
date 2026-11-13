import type { PlaybackAlarm } from "../library/alarm-model";
import { AlarmDialog } from "../components/home-dashboard/AlarmDialog";
import { LibrarySelectionPicker } from "../components/LibrarySelectionPicker";
import { createAchievementLoading } from "../library/achievement-loading";
import { calendarHolidayCountry, detectHolidayCountry } from "../library/public-holidays";
import { createHomeCalendar } from "../home/calendar";
import { HomeCalendarDialog } from "../components/HomeCalendarDialog";
import { createEffect, createMemo, createSignal, Show, onCleanup, onMount } from "solid-js";
import { HomeDashboardView } from "../components/HomeDashboardView";
import { HomeWeatherDialog } from "../components/HomeWeatherDialog";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { requestAede } from "../platform/desktop";
import { parseAccountRadioFavourites } from "../radio/account-favourites";
import {
  accountPreferenceOwner,
  interfacePreferences,
  interfaceProfileIdentity,
  interfaceProfileOwner,
} from "../library/account-preferences";
import { announceSetting } from "../library/saved-settings";
import { sourceLabel } from "../library/sources";
import { locale, t } from "../i18n";
import { createHomeMedia } from "../home/media";
import { createHomeProfile } from "../home/profile";
import { encodeHomeAvatar } from "../home/avatar";
import { homePreferenceKey } from "../home/settings";
import { readHomeStatistics, refreshHomeStatistics } from "../home/statistics-read";
import {
  emptyHomeData,
  homeDataFromStatistics,
  homeSummaryWithRadioFavourites,
} from "../home/projection";
import { createHomeLocation } from "../home/automatic-location";
import { createHomeWeatherRead } from "../home/weather-read";
import type { HomeWeatherLocation } from "../home/weather";
import type { HomeResource, HomeWeather } from "../components/home-dashboard/types";
/** The Home host reuses Aède facts, shared private preferences and the existing player/artwork services. */
export function HomePage(props: { onGenre?: ((genre: string) => void) | undefined }) {
  const library = useLibrary();
  onMount(() => {
    if (calendarHolidayCountry() || !navigator.permissions) return;
    const location = new AbortController();
    onCleanup(() => location.abort());
    void navigator.permissions
      .query({ name: "geolocation" })
      .then(async (permission) => {
        if (permission.state === "granted" && !location.signal.aborted && !calendarHolidayCountry())
          await detectHolidayCountry(location.signal);
      })
      .catch(() => {});
  });
  let initialProjection: ReturnType<typeof interfaceProfileIdentity> | undefined,
    initialError = "";
  try {
    initialProjection = interfaceProfileIdentity();
  } catch (failure) {
    initialError = String(failure);
  }
  const [projection, setProjection] = createSignal(initialProjection),
    [projectionError, setProjectionError] = createSignal(initialError),
    [alarmEditor, setAlarmEditor] = createSignal<{ previous?: PlaybackAlarm }>(),
    [weatherOpen, setWeatherOpen] = createSignal(false),
    [dialogError, setDialogError] = createSignal(""),
    [refreshing, setRefreshing] = createSignal(false);
  const identity = createMemo(() => ({
    session: library.session(),
    source: library.source(),
    projection: projection(),
  }));
  const profile = createHomeProfile({
    identity,
    read: () => {
      const held = identity();
      if (
        !held.projection ||
        interfaceProfileOwner() !== accountPreferenceOwner(held.session, held.source)
      )
        throw new Error(projectionError() || t("Préférences de l’accueil en cours de chargement."));
      return interfacePreferences.getItem(homePreferenceKey);
    },
    write: (value) => {
      const held = identity();
      if (
        held.projection !== interfaceProfileIdentity() ||
        interfaceProfileOwner() !== accountPreferenceOwner(held.session, held.source)
      )
        throw new Error(t("Le compte de l’accueil a changé."));
      const raw = JSON.stringify(value);
      interfacePreferences.setItem(homePreferenceKey, raw);
      announceSetting(homePreferenceKey, raw);
    },
    encode: encodeHomeAvatar,
  });
  const statsNeeded = createMemo(() =>
    profile
      .value()
      .layout.some(
        (row) =>
          row.visible &&
          !["profile", "clock", "weather", "events", "achievements"].includes(row.id),
      ),
  );
  const catalogue = createMemo(
    () =>
      JSON.stringify(library.trackSources().find((row) => row.source === library.source())) ?? "",
  );
  const statsScope = createMemo(() => {
    const owner = library.session();
    return owner && statsNeeded()
      ? { owner, source: library.source(), catalogue: catalogue() }
      : false;
  });
  const statistics = createDiagnosticRead(statsScope, (held, admission) =>
    readHomeStatistics(held.owner, held.source, admission.current),
  );
  const summaryVisible = createMemo(
    () =>
      profile.ready() &&
      profile.value().layout.some((row) => row.id === "personalSummary" && row.visible),
  );
  const radioFavourites = createDiagnosticRead(
    () => {
      const owner = library.session();
      return owner && summaryVisible() ? { owner, source: library.source() } : false;
    },
    async ({ owner, source }) =>
      parseAccountRadioFavourites(
        await requestAede("/api/me/v1/preferences", {}, "GET", null, source, owner),
      ).length,
  );
  const location = createMemo(() =>
      profile.value().location ? JSON.stringify(profile.value().location) : undefined,
    ),
    weatherVisible = createMemo(() =>
      profile.value().layout.some((row) => row.id === "weather" && row.visible),
    );
  const weatherScope = createMemo(() => {
    const configured = location(),
      language = locale();
    return weatherVisible() && configured
      ? { identity: identity(), location: JSON.parse(configured) as HomeWeatherLocation, language }
      : false;
  });
  const position = createHomeLocation({
    identity,
    ready: profile.ready,
    enabled: weatherVisible,
    location: () => profile.value().location,
    choose: (location) => profile.update((value) => ({ ...value, location })),
  });
  const weather = createHomeWeatherRead(weatherScope);
  const weatherData = createMemo<HomeResource<HomeWeather>>(() => {
    if (!weatherScope())
      return position.pending()
        ? { status: "loading", message: t("Recherche de votre position…") }
        : {
            status: position.error() ? "error" : "unavailable",
            message: position.error() || t("Choisissez une ville pour afficher la météo."),
          };
    const value = weather.current();
    if (value) return { status: "ready", value };
    return weather.pending()
      ? { status: "loading" }
      : {
          status: "error",
          message: weather.error() || t("La météo est indisponible pour le moment."),
        };
  });
  const achievements = createAchievementLoading(
    () =>
      profile.ready() &&
      profile.value().layout.some((row) => row.id === "achievements" && row.visible)
        ? library.session()
        : undefined,
    library.source,
  );
  const statisticsData = createMemo(() => {
    const value = statistics.current();
    return value
      ? homeDataFromStatistics(value)
      : emptyHomeData(
          statistics.pending() ? "loading" : statistics.error() ? "error" : "unavailable",
          statistics.error() || t("Connectez-vous pour afficher vos statistiques personnelles."),
        );
  });
  const personalSummary = createMemo(() =>
    homeSummaryWithRadioFavourites(
      statisticsData().personalSummary,
      radioFavourites.current(),
      radioFavourites.pending(),
    ),
  );
  const data = createMemo(() => {
    const queue = library.listenLater,
      source = library.source();
    const listenLater: HomeResource<
      readonly import("../components/home-dashboard/types").HomeMediaItem[]
    > =
      !queue || !queue.supported(source)
        ? {
            status: queue?.loading(source) ? "loading" : "unavailable",
            message: queue?.error(source) || t("Mettez à jour Aède pour À écouter plus tard."),
          }
        : {
            status: "ready",
            ...(queue.error(source) ? { incomplete: queue.error(source) } : {}),
            value: queue.items(source).map((item) => ({
              id: item.reference,
              kind: item.reference.startsWith("track:") ? "track" : "album",
              title: item.title ?? t("Élément indisponible"),
              playable: item.available,
              subtitle: item.progress_limited
                ? t("Suivi partiel des portions écoutées.")
                : t("{0}/{1} titres écoutés", item.completed_tracks, item.track_count),
            })),
          };
    return {
      ...statisticsData(),
      get personalSummary() {
        return personalSummary();
      },
      weather: weatherData(),
      listenLater,
      achievements: achievements.current()
        ? { status: "ready" as const, value: achievements.current()! }
        : {
            status: achievements.pending()
              ? ("loading" as const)
              : achievements.error()
                ? ("error" as const)
                : ("unavailable" as const),
            message: achievements.error() || t("Connectez-vous pour afficher vos trophées."),
          },
    };
  });
  const [calendarOpen, setCalendarOpen] = createSignal(false);
  createEffect(() => {
    identity();
    setCalendarOpen(false);
    setAlarmEditor(undefined);
  });
  const calendar = createHomeCalendar({
    owner: library.session,
    source: library.source,
    visible: () =>
      profile.ready() && profile.value().layout.some((row) => row.id === "events" && row.visible),
  });
  const media = createHomeMedia(
    library,
    () =>
      !!library.session() &&
      (!!statistics.current() || !!library.listenLater?.supported(library.source())),
    props.onGenre,
  );
  function choose(location: HomeWeatherLocation) {
    if (profile.update((value) => ({ ...value, location }))) {
      setWeatherOpen(false);
      setDialogError("");
    } else setDialogError(profile.error());
  }
  function refresh() {
    if (refreshing()) return;
    const held = identity();
    setRefreshing(true);
    profile.reload();
    void refreshHomeStatistics(
      () => identity() === held,
      library.externalListening.retry,
      statistics.refetch,
      [
        weather.refetch,
        () => library.listenLater?.refresh(library.source()),
        calendar.refresh,
        achievements.refetch,
        radioFavourites.refetch,
      ],
    )
      .catch(() => {
        /* The external reporter retains its visible retry error. */
      })
      .finally(() => {
        if (identity() === held) setRefreshing(false);
      });
  }
  createEffect(() => {
    identity();
    setWeatherOpen(false);
    setDialogError("");
    setRefreshing(false);
  });
  onMount(() => {
    const settingsLoaded = () => {
      try {
        setProjection(interfaceProfileIdentity());
        setProjectionError("");
      } catch (failure) {
        setProjectionError(String(failure));
      }
      profile.reload();
    };
    const visible = () => {
      if (!document.hidden && !refreshing()) {
        void statistics.refetch();
        void weather.refetch();
      }
    };
    window.addEventListener("phemios-settings-loaded", settingsLoaded);
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(visible, 60000);
    onCleanup(() => {
      clearInterval(timer);
      window.removeEventListener("phemios-settings-loaded", settingsLoaded);
      document.removeEventListener("visibilitychange", visible);
    });
  });
  return (
    <section class="page home-page">
      <Show when={alarmEditor()} keyed>
        {({ previous }) => (
          <AlarmDialog
            editing={previous}
            picker={(onSelect) => <LibrarySelectionPicker onSelect={onSelect} radios />}
            osSupported={library.alarms.osSupported()}
            osReason={library.alarms.osReason()}
            error={library.alarms.error()}
            onSave={(at, selection, os, settings) =>
              previous
                ? library.alarms.update(previous, at, selection, os, settings)
                : library.alarms.add(at, selection, os, settings)
            }
            onClose={() => setAlarmEditor(undefined)}
          />
        )}
      </Show>
      <Show when={calendarOpen()}>
        <HomeCalendarDialog
          sources={calendar.sources()}
          busy={calendar.busy()}
          canEdit={calendar.canEdit()}
          error={calendar.error()}
          onClose={() => setCalendarOpen(false)}
          onAdd={calendar.add}
          onRemove={calendar.remove}
        />
      </Show>
      <HomeDashboardView
        onAlarmCreate={() => setAlarmEditor({})}
        onAlarmEdit={(previous) => setAlarmEditor({ previous })}
        alarms={{
          get items() {
            return library.alarms.items();
          },
          get error() {
            return library.alarms.error();
          },
          get available() {
            return library.alarms.available() && !library.alarms.pending();
          },
          onRemove: library.alarms.remove,
        }}
        sleepTimer={{
          get phase() {
            return library.sleepTimer.phase();
          },
          get remainingMs() {
            return library.sleepTimer.remainingMs();
          },
          get error() {
            return library.sleepTimer.error();
          },
          get unavailable() {
            return library.sleepTimer.unavailable();
          },
          onStart: library.sleepTimer.start,
          onCancel: library.sleepTimer.cancel,
        }}
        holidayCountry={calendarHolidayCountry()}
        calendarEvents={calendar.events()}
        calendarBusy={calendar.busy()}
        calendarConfigured={calendar.sources().length > 0}
        calendarError={calendar.error()}
        calendarPartial={calendar.partial()}
        onCalendarConfigure={() => setCalendarOpen(true)}
        identity={identity()}
        profile={{
          name: library.savedSettings.accountName() ?? t("Mon espace"),
          subtitle: sourceLabel(library.source()),
          avatarUrl: profile.value().avatarUrl,
        }}
        layout={profile.value().layout}
        limits={profile.value().limits}
        topMaximum={statistics.current()?.top_limits}
        listenLaterBusy={
          library.listenLater?.loading(library.source()) ||
          library.session()?.account.role === "auditor"
        }
        onListenLaterRemove={(item) => {
          void library.listenLater?.remove(item.id);
        }}
        data={data()}
        busy={profile.busy()}
        refreshing={
          refreshing() ||
          statistics.pending() ||
          weather.pending() ||
          calendar.busy() ||
          achievements.pending()
        }
        error={[profile.error(), library.savedSettings.error(), library.externalListening.error()]
          .filter(Boolean)
          .join(" · ")}
        message={library.savedSettings.status()}
        onLayoutChange={(layout) => {
          profile.update((value) => ({ ...value, layout }));
        }}
        onLimitsChange={(limits) => {
          profile.update((value) => ({ ...value, limits }));
        }}
        artwork={media.artwork}
        onOpen={media.open}
        onPlay={media.play}
        onAvatarFile={(file) => void profile.avatar(file)}
        onAvatarUrl={(avatarUrl) => {
          profile.update((value) => ({ ...value, avatarUrl }));
        }}
        onAvatarClear={() => {
          profile.update((value) => {
            const next = { ...value };
            delete next.avatarUrl;
            return next;
          });
        }}
        onWeatherConfigure={() => {
          setDialogError("");
          setWeatherOpen(true);
        }}
        weatherLocating={position.pending()}
        weatherLocationError={weatherScope() ? position.error() : ""}
        onWeatherLocate={() => void position.locate()}
        onRefresh={refresh}
      />
      <HomeWeatherDialog
        open={weatherOpen()}
        identity={identity()}
        current={profile.value().location}
        busy={profile.busy()}
        error={dialogError()}
        onChoose={choose}
        onClose={() => setWeatherOpen(false)}
      />
    </section>
  );
}
