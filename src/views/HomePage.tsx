import { HomeSignInView } from "../components/HomeSignInView";
import { createAccountConnection } from "../components/account-connection";
import { createToolPreferences } from "../library/tool-preferences";
import { CoverPlay } from "../components/CoverPlay";
import { latestEpisode, recentSubscriptions } from "../podcasts/latest";
import { createHomeRandom } from "../home/discovery";
import { sourceCapabilities } from "../library/album-visibility";
import { demandPage } from "../library/catalogue-request";
import type { PlaybackAlarm } from "../library/alarm-model";
import { AlarmDialog } from "../components/home-dashboard/AlarmDialog";
import { LibrarySelectionPicker } from "../components/LibrarySelectionPicker";
import { createAchievementLoading } from "../library/achievement-loading";
import {
  calendarHolidayCountry,
  detectHolidayCountry,
  storedHolidayCountry,
} from "../library/public-holidays";
import { createHomeCalendar } from "../home/calendar";
import { HomeCalendarDialog } from "../components/HomeCalendarDialog";
import { createEffect, createMemo, createSignal, Show, onCleanup, onMount } from "solid-js";
import { HomeDashboardView } from "../components/HomeDashboardView";
import { HomeWeatherDialog } from "../components/HomeWeatherDialog";
import { ConcertsWidget } from "../components/home-dashboard/ConcertsWidget";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { isNative, requestAede } from "../platform/desktop";
import { readFavouriteCollectionCount } from "../library/collection-card-actions";
import { parseAccountRadioFavourites } from "../radio/account-favourites";
import {
  accountPreferenceOwner,
  interfacePreferences,
  interfaceProfileIdentity,
  interfaceProfileOwner,
} from "../library/account-preferences";
import { createFreshStatus } from "../library/fresh-status";
import { announceSetting } from "../library/saved-settings";
import { sourceLabel } from "../library/sources";
import { locale, t } from "../i18n";
import { createHomeMedia } from "../home/media";
import { createHomeProfile } from "../home/profile";
import { encodeHomeAvatar } from "../home/avatar";
import { homePreferenceKey } from "../home/settings";
import { createHomeStatisticsRead, refreshHomeStatistics } from "../home/statistics-read";
import {
  emptyHomeData,
  homeDataFromStatistics,
  homeSummaryWithAccountFavourites,
} from "../home/projection";
import { createHomeLocation } from "../home/automatic-location";
import { createHomeWeatherRead } from "../home/weather-read";
import type { HomeWeatherLocation } from "../home/weather";
import type { HomeResource, HomeWeather } from "../components/home-dashboard/types";
/** The Home host reuses Aède facts, shared private preferences and the existing player/artwork services. */
type HomePageProps = {
  onNavigate: (hash: string) => void;
  onGenre?: ((genre: string) => void) | undefined;
  onStartupReady?: (() => void) | undefined;
  onRecentAlbums?: (() => void) | undefined;
};
/** Sign-in is available before the engine starts; private Home services mount only after admission. */
export function HomePage(props: HomePageProps) {
  const library = useLibrary();
  const account = createAccountConnection();
  onMount(() => {
    if (!library.session() && !library.demo) props.onStartupReady?.();
  });
  return (
    <>
      <account.Dialog />
      <Show
        when={library.demo || library.session()}
        fallback={
          <HomeSignInView
            ready={!library.restoringSessions() && !account.busy()}
            opened={account.opened()}
            onConnect={() => account.open(isNative() ? "local" : "server")}
          />
        }
      >
        <ConnectedHomePage {...props} account={account} />
      </Show>
    </>
  );
}
function ConnectedHomePage(
  props: HomePageProps & { account: ReturnType<typeof createAccountConnection> },
) {
  const library = useLibrary();
  const saved = createFreshStatus(library.savedSettings.status);
  const account = props.account;
  const albumTools = createToolPreferences();
  const releaseArtwork = library.waitForHomeArtwork();
  onCleanup(releaseArtwork);
  onMount(() => {
    if (storedHolidayCountry() || !navigator.permissions) return;
    const location = new AbortController();
    onCleanup(() => location.abort());
    void navigator.permissions
      .query({ name: "geolocation" })
      .then(async (permission) => {
        if (permission.state === "granted" && !location.signal.aborted && !storedHolidayCountry())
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
          ![
            "profile",
            "clock",
            "weather",
            "events",
            "concerts",
            "achievements",
            "randomPlayback",
            "subscriptions",
            "recentAlbums",
          ].includes(row.id),
      ),
  );
  const catalogue = createMemo(() => {
    const source = library.source();
    const owner = library.session();
    const snapshot = library.publicSnapshot(source);
    if (!owner || snapshot?.accountId !== owner.account.id) return;
    return snapshot.catalogueOnDemand?.revision ?? snapshot.scannedAt;
  });
  const statsScope = createMemo(() => {
    const owner = library.session();
    const publication = catalogue();
    return owner && publication !== undefined && statsNeeded()
      ? {
          owner,
          source: library.source(),
          catalogue: publication,
          policy: library.parental.viewScope(),
        }
      : false;
  });
  const statistics = createHomeStatisticsRead(statsScope, library.listeningCheckpoint);
  createEffect(() => {
    if (!library.session() || !profile.ready()) return;
    if (statsNeeded() && !statistics.current() && !statistics.error()) return;
    const frame = requestAnimationFrame(() => {
      const settled = requestAnimationFrame(releaseArtwork);
      onCancel = () => cancelAnimationFrame(settled);
    });
    let onCancel = () => cancelAnimationFrame(frame);
    onCleanup(() => onCancel());
  });
  const summaryVisible = createMemo(
    () =>
      profile.ready() &&
      profile.value().layout.some((row) => row.id === "personalSummary" && row.visible),
  );
  const summaryScope = createMemo(() => {
    const owner = library.session();
    return owner && summaryVisible() ? { owner, source: library.source() } : false;
  });
  const collectionFavourites = createDiagnosticRead(
    summaryScope,
    ({ source, owner }, admission) =>
      readFavouriteCollectionCount(source, owner, admission.current),
    { retainOnError: true },
  );
  const radioFavourites = createDiagnosticRead(
    summaryScope,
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
    if (value)
      return { status: "ready", value, ...(weather.error() && { incomplete: weather.error() }) };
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
    if (value) return homeDataFromStatistics(value);
    const failure = statistics.error();
    if (
      statistics.pending() ||
      (statsNeeded() && library.session() && catalogue() === undefined && library.busy())
    )
      return emptyHomeData("loading");
    return failure
      ? emptyHomeData("error", failure)
      : emptyHomeData(
          "unavailable",
          library.session()
            ? t("Synchroniser la bibliothèque")
            : t("Connectez-vous pour afficher vos statistiques personnelles."),
        );
  });
  const personalSummary = createMemo(() =>
    homeSummaryWithAccountFavourites(statisticsData().personalSummary, {
      annotatedCount: statistics.current()?.personal_summary.favourites,
      radioCount: radioFavourites.current(),
      radioPending: radioFavourites.pending(),
      collectionCount: collectionFavourites.current(),
      collectionsPending: collectionFavourites.pending(),
    }),
  );
  const listenLater = library.listenLater;
  const listenLaterData = createMemo<
    HomeResource<readonly import("../components/home-dashboard/types").HomeMediaItem[]>
  >(() => {
    const queue = library.listenLater,
      source = library.source();
    const listenLaterError = queue?.error(source);
    const radios = library.radioListenLater;
    const error = [listenLaterError, radios.error()].filter(Boolean).join(" · ");
    const radioItems = radios.stations().map((station) => ({
      id: station.uuid,
      kind: "radio" as const,
      title: station.name,
      playable: true,
      subtitle: t("Radio en direct"),
    }));
    return !queue || !queue.supported(source)
      ? radioItems.length
        ? {
            status: "ready",
            value: radioItems,
            ...(error && { incomplete: error }),
          }
        : {
            status:
              queue?.loading(source) ||
              radios.loading() ||
              (queue?.waiting(source) && library.busy())
                ? "loading"
                : error
                  ? "error"
                  : "unavailable",
            message:
              error ||
              (queue?.waiting(source)
                ? t("Synchroniser la bibliothèque")
                : library.session()
                  ? t("Mettez à jour Aède pour À écouter plus tard.")
                  : t("Connectez-vous pour afficher vos statistiques personnelles.")),
          }
      : {
          status: "ready",
          ...(error ? { incomplete: error } : {}),
          value: [
            ...queue.items(source).map((item) => ({
              id: item.reference,
              kind: item.reference.startsWith("track:") ? ("track" as const) : ("album" as const),
              title: item.title ?? t("Élément indisponible"),
              playable: item.available,
              releaseReference: item.release,
              exactEdition: item.reference.startsWith("release:"),
              subtitle: item.progress_limited
                ? t("Suivi partiel des portions écoutées.")
                : t("{0}/{1} pistes écoutées", item.completed_tracks, item.track_count),
            })),
            ...radioItems,
          ],
        };
  });
  const random = createHomeRandom(library, () => profile.value().randomKind ?? "album");
  const latestAlbums = createDiagnosticRead(
    () => {
      const source = library.source(),
        owner = library.session(),
        snapshot = library.publicSnapshot(source);
      return profile.ready() &&
        profile.value().layout.some((row) => row.id === "recentAlbums" && row.visible) &&
        owner &&
        snapshot
        ? {
            source,
            owner,
            snapshot,
            policy: library.parental.viewScope(),
            editions: albumTools.value().artistEditionView,
          }
        : false;
    },
    async ({ source, owner, snapshot, editions }, admission) => {
      if (!(await sourceCapabilities(source, owner)).includes("catalogue_added_order_v1"))
        throw Error(
          t("Mettez à jour puis redémarrez Aède pour afficher les derniers albums ajoutés."),
        );
      if (!admission.current()) return [];
      const page = await demandPage(
        "albums",
        source,
        owner,
        snapshot,
        {
          separate_editions: String(editions === "separate"),
          sort: "added",
          order: "desc",
          added_min: "0",
          added_max: String(Math.floor(Date.now() / 1000)),
        },
        0,
        10,
      );
      if (admission.current()) library.rememberCatalogue(source, snapshot, "albums", page.items);
      return page.items.map((row) => ({
        id: row.reference,
        kind: "album" as const,
        title: row.title,
        subtitle: row.year ? String(row.year) : undefined,
      }));
    },
  );
  const subscriptionsData = createMemo(() => ({
    status: library.podcastSubscriptions.ready()
      ? ("ready" as const)
      : library.podcastSubscriptions.error()
        ? ("error" as const)
        : ("loading" as const),
    message: library.podcastSubscriptions.error(),
    value: library.podcastSubscriptions.ready()
      ? recentSubscriptions(library.podcastSubscriptions.feeds()).map((feed) => {
          const episode = latestEpisode(feed.episodes);
          return {
            id: feed.url,
            feedUrl: feed.url,
            kind: "podcast" as const,
            title: feed.title,
            subtitle: episode?.title,
            image: feed.image,
            playable: !!episode,
            unplayed: !!episode && !library.podcastListened.has(feed.url, episode.id),
          };
        })
      : undefined,
  }));
  const data = createMemo(() => {
    return {
      ...statisticsData(),
      subscriptions: subscriptionsData(),
      recentAlbums: latestAlbums.current()
        ? { status: "ready" as const, value: latestAlbums.current()! }
        : {
            status:
              latestAlbums.pending() ||
              (!library.publicSnapshot(library.source()) && library.busy())
                ? ("loading" as const)
                : latestAlbums.error()
                  ? ("error" as const)
                  : ("unavailable" as const),
            message: latestAlbums.error() || t("Synchroniser la bibliothèque"),
          },
      get personalSummary() {
        return personalSummary();
      },
      weather: weatherData(),
      get listenLater() {
        return listenLaterData();
      },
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
      (!!statistics.current() ||
        !!library.listenLater?.supported(library.source()) ||
        library.radioListenLater.available() ||
        library.podcastSubscriptions.ready() ||
        !!latestAlbums.current()),
    props.onGenre,
    props.onNavigate,
  );
  createEffect(() => {
    const ready = props.onStartupReady;
    if (
      !ready ||
      library.restoringSessions() ||
      (library.session() && !profile.ready()) ||
      statistics.pending() ||
      radioFavourites.pending() ||
      collectionFavourites.pending() ||
      calendar.busy() ||
      achievements.pending() ||
      weather.pending() ||
      media.pendingArtwork() ||
      (profile.value().layout.some((row) => row.id === "profile" && row.visible) &&
        library.listenLater?.loading(library.source()))
    )
      return;

    // Let the first visible cards register their artwork before revealing the dashboard.
    let paint = requestAnimationFrame(() => {
      paint = requestAnimationFrame(ready);
    });
    onCleanup(() => cancelAnimationFrame(paint));
  });
  function openCityPicker() {
    setDialogError("");
    setWeatherOpen(true);
  }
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
        collectionFavourites.refetch,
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
    const visible = () => !document.hidden && !refreshing();
    const refreshStatistics = () => {
      if (visible()) void statistics.refetch();
    };
    const refreshWeather = () => {
      if (visible()) void weather.refetch();
    };
    const onVisibility = () => {
      refreshStatistics();
      refreshWeather();
    };
    window.addEventListener("phemios-settings-loaded", settingsLoaded);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = setInterval(refreshStatistics, 60_000);
    const weatherTimer = setInterval(refreshWeather, 5 * 60_000);
    onCleanup(() => {
      clearInterval(timer);
      clearInterval(weatherTimer);
      window.removeEventListener("phemios-settings-loaded", settingsLoaded);
      document.removeEventListener("visibilitychange", onVisibility);
    });
  });
  return (
    <section
      class="page home-page"
      data-navigation-loading={!statistics.current() && statistics.pending() ? "" : undefined}
    >
      <Show when={alarmEditor()} keyed>
        {({ previous }) => (
          <AlarmDialog
            editing={previous}
            picker={(onSelect) => (
              <LibrarySelectionPicker onSelect={onSelect} radios currentQueue />
            )}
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
        account={
          library.demo
            ? undefined
            : {
                connected: !!library.session(),
                busy: account.busy(),
                error: account.error(),
                onConnect: account.open,
                onDisconnect: account.disconnect,
              }
        }
        randomKind={profile.value().randomKind ?? "album"}
        onRandomKindChange={(randomKind) => profile.update((value) => ({ ...value, randomKind }))}
        onRandomPlay={random.play}
        randomBusy={random.busy()}
        randomError={random.error()}
        onRecentAlbums={props.onRecentAlbums}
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
          avatarInstrument: profile.value().avatarInstrument,
        }}
        layout={profile.value().layout}
        limits={profile.value().limits}
        topMaximum={statistics.current()?.top_limits}
        listenLaterBusy={
          library.listenLater?.loading(library.source()) ||
          library.radioListenLater.busy() ||
          library.session()?.account.role === "auditor"
        }
        onListenLaterRemove={(item) => {
          if (item.kind === "radio") void library.radioListenLater.remove(item.id);
          else void listenLater?.remove(item.id);
        }}
        onListenLaterClear={
          listenLater?.canClear(library.source()) || library.radioListenLater.stations().length
            ? media.clearListenLater
            : undefined
        }
        data={data()}
        busy={profile.busy()}
        refreshing={
          refreshing() ||
          statistics.pending() ||
          weather.pending() ||
          calendar.busy() ||
          achievements.pending()
        }
        error={[
          profile.error(),
          library.savedSettings.error(),
          library.externalListening.error(),
          statistics.retainedError(),
        ]
          .filter(Boolean)
          .join(" · ")}
        message={saved()}
        onLayoutChange={(layout) => {
          profile.update((value) => ({ ...value, layout }));
        }}
        onLimitsChange={(limits) => {
          profile.update((value) => ({ ...value, limits }));
        }}
        artwork={media.artwork}
        albumActions={(item) => (
          <CoverPlay
            reference={item.id}
            title={item.title}
            withFavourite
            onPlay={() => media.play(item)}
          />
        )}
        onOpen={media.open}
        onPlay={media.play}
        onAvatarFile={(file) => void profile.avatar(file)}
        onAvatarUrl={(avatarUrl) => profile.setAvatar({ avatarUrl })}
        onAvatarInstrument={(avatarInstrument) => profile.setAvatar({ avatarInstrument })}
        onAvatarClear={() => profile.setAvatar({})}
        onWeatherConfigure={openCityPicker}
        renderConcerts={() => (
          <ConcertsWidget location={profile.value().location} onChooseCity={openCityPicker} />
        )}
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
