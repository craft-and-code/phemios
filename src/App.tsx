import { LibraryConnectionPrompt } from "./components/LibraryConnectionPrompt";
import { ApplicationFeedback } from "./components/ApplicationFeedback";
import { NotificationProvider, useNotifications } from "./components/NotificationProvider";
import { NotificationBell, NotificationToasts } from "./components/NotificationCenter";
import { accountPreferenceOwner } from "./library/account-preferences";
import { AudioChainIndicator } from "./components/AudioChainIndicator";
import { installNavigationApplicationControls } from "./navigation/application-controls";
import { MtvPage } from "./views/MtvPage";
import { ReceiverActions } from "./components/ReceiverDialog";
import { AccountRecovery } from "./components/AccountRecovery";
import { ChromecastControl } from "./components/ChromecastControl";
import { AirPlayControl } from "./components/AirPlayControl";
import { CatalogueArtwork } from "./components/CatalogueArtwork";
import { createDemandEntity } from "./library/demand-catalogue";
import { PageLoader } from "./components/PageLoader";
import { suppressContentSelection } from "./navigation/content-selection";
import { collectionSearchInput } from "./library/search-input";
import { MusicEntityPage } from "./views/MusicEntityPage";
import {
  listenDiagnosticFaults,
  listenForDvdControls,
  listenForMediaKeys,
  nativeLanguageSupported,
  publishMediaKeys,
  publishNativeLanguage,
} from "./platform/desktop";
import { followNativeLanguage } from "./library/native-language";
import { catalogAlbumEditions } from "./library/group-album-editions";
import { TelevisionHost } from "./presentation/TelevisionHost";
import { ViewSessionProvider, useViewSession } from "./navigation/ViewSession";
import { createLoginViews } from "./navigation/view-session";
import { createCollectionMenuChoices } from "./library/collection-menu-choices";
import { createCollectionAlbums } from "./library/collection-albums";
import { AlbumCatalog, type AlbumCatalogControls } from "./views/AlbumCatalog";
import {
  createCatalogPresentation,
  supportsCoverFlow,
  catalogShellCompact,
  type CatalogueLayoutChange,
  type CatalogPresentation,
} from "./navigation/catalog-presentation";
import {
  isCollectionMenuId,
  collectionMenuName,
  reconcileCollectionMenus,
} from "./navigation/collection-menu";
import { controlAudioShortcut, toggleAudioShortcut } from "./navigation/audio-shortcut";
import { shortcutForTarget } from "./navigation/shortcut-target";
import { ConnectionNotice } from "./components/ConnectionNotice";
import type { BiographyReturn } from "./library/biography-navigation";
import { createRecognition } from "./navigation/recognition";
import { songRecognitionEnabled } from "./library/track-recognition";
import { RecognitionButton } from "./components/RecognitionButton";
import { RecognitionPage } from "./views/RecognitionPage";
import { CatalogSearch } from "./components/CatalogSearch";
import { searchContext } from "./navigation/search-context";
import { HomeHeaderAvatar } from "./components/HomeHeaderAvatar";
import { BrandWordmark } from "./components/BrandWordmark";
import { parentalPageScope, parentalRouteAllowed } from "./library/parental-route";
import { ParentalNotice } from "./components/ParentalNotice";
import { RecentAlbumsFilter } from "./components/RecentAlbumsFilter";
import { ArtistViewActions } from "./components/ArtistViewActions";
import { CatalogActions } from "./components/CatalogActions";
import { LibraryCoverSize } from "./components/LibraryCoverSize";
import { StickyHeader } from "./components/StickyHeader";
import { SidebarNavigation } from "./components/SidebarNavigation";
import { createCoverPosition } from "./visualizer/cover-position";
import { contextualReference, footerTransport } from "./navigation/contextual-play";
import { Feedback } from "./components/Feedback";
import { AedeDiagnosticDialog } from "./components/AedeDiagnosticDialog";
import { aedeDiagnostics } from "./library/aede-diagnostics";
import { activateExternalLink } from "./navigation/external-links";
import { isNative, openExternalLink } from "./platform/desktop";
import { needsCatalogPrompt } from "./navigation/catalog-prompt";
import { createShortcuts } from "./navigation/shortcuts";
import {
  createMenuPreferences,
  visibleMenu,
  menuItem,
  menuLabel,
} from "./navigation/menu-preferences";
import { LabelsPage } from "./views/LabelsPage";
import { LabelPage } from "./views/LabelPage";
import { createToolPreferences } from "./library/tool-preferences";
import { catalogueCoverSections } from "./library/cover-sizing";
import { t } from "./i18n";
import {
  onMount,
  onCleanup,
  createEffect,
  ErrorBoundary,
  createMemo,
  createResource,
  createSignal,
  For,
  Show,
  on,
} from "solid-js";
import { createNavigation, browserNavigationHost } from "./navigation/history";
import { browseArtists, selectAlbumYear } from "./library/selection";
import { catalogRails } from "./navigation/rails";
import { filterArtists, filterAlbums } from "./library/filtering";
import { distributions } from "./library/distribution";
import { mergeTrackHistograms } from "./library/track-browsing";
import type { TrackHistogram } from "./library/track-page";
import { PodcastPlayerBar } from "./components/PodcastPlayerBar";
import { SelectionCollection } from "./components/SelectionCollection";
import { RadioPlayerBar } from "./components/RadioPlayerBar";
import { DvdPlayerBar } from "./components/DvdPlayerBar";
import { PlayerBar } from "./components/PlayerBar";
import { FilterBar } from "./components/FilterBar";
import { Icon } from "./components/Icon";
import { useLibrary } from "./library/context";
import { SettingsPage } from "./views/SettingsPage";
import { sourceLabel, referenceSource } from "./library/sources";
import { createScopedFilters } from "./navigation/scoped-filters";
import { parseRoute, artistCatalog, navigationLabel, type Route } from "./navigation/routes";
import { airPlayRoute, airPlayPresentation } from "./platform/airplay";
import { getRuntimeInfo } from "./platform/desktop";
import { LibraryPage } from "./views/LibraryPage";
import { ArtistPage } from "./views/ArtistPage";
import { createTrackPaging } from "./navigation/track-paging";
import { TracksPage } from "./views/TracksPage";
import { TrackPage } from "./views/TrackPage";
import { TagsPage } from "./views/TagsPage";
import { AlbumPage } from "./views/AlbumPage";
import { PlaybackPage } from "./views/PlaybackPage";
import { VideoPlayerBar } from "./components/VideoPlayerBar";
import { WorkspacePage } from "./views/WorkspacePage";
import { createPlaybackArtwork, playbackDisplay } from "./library/playback-display";

/** Native application shell, also rendered with offline fixtures by development tools. */
export function App(props: { onStartupReady?: (() => void) | undefined } = {}) {
  onCleanup(listenDiagnosticFaults());
  followNativeLanguage({ supported: nativeLanguageSupported, publish: publishNativeLanguage });
  const library = useLibrary();
  const lifetime = createLoginViews(library.session);
  return (
    <NotificationProvider
      owner={accountPreferenceOwner(library.session(), library.source())}
      generation={library.session()}
    >
      <Show when={lifetime()} keyed>
        {(login) => (
          <ViewSessionProvider>
            <TelevisionHost />
            <AppContent onStartupReady={props.onStartupReady} freshLogin={login.fresh} />
          </ViewSessionProvider>
        )}
      </Show>
    </NotificationProvider>
  );
}

/** Navigation may remount pages without recreating their presentation memory. */
function AppContent(props: { onStartupReady?: (() => void) | undefined; freshLogin: boolean }) {
  const library = useLibrary();
  const [mtvVisited, setMtvVisited] = createSignal(false);
  const notifications = useNotifications();
  const browsing = createToolPreferences();
  const menu = createMenuPreferences();
  const shortcuts = createShortcuts();
  let globalSearchField: HTMLInputElement | undefined;
  const [recentNow, setRecentNow] = createSignal(Math.floor(Date.now() / 1000));
  const parentalSectionAllowed = (id: string) => {
    if (id === "tag-editor") return library.session()?.account.role === "admin";
    if (id === "mtv")
      return (
        library.parental.available() &&
        !library.session()?.account.parental_enabled &&
        !library.parental.status()?.policy.enabled
      );
    if (id === "radio") return library.parental.radioAllowed();
    if (id === "podcasts") return library.parental.podcastsAllowed();
    const policy = library.parental.status()?.policy;
    return !(policy?.enabled && policy.hidden_menus?.some((entry) => entry === id));
  };
  const admittedRoute = (route: Route) =>
    parentalRouteAllowed(
      route,
      library.parental.available,
      parentalSectionAllowed,
      !library.session(),
    );
  const visibleMenus = createMemo(() =>
    visibleMenu(
      menu.value(),
      new Set([
        ...(!library.session() ? menu.value().order.filter(isCollectionMenuId) : []),
        ...menu
          .value()
          .order.filter(
            (id) => !parentalSectionAllowed(isCollectionMenuId(id) ? "collections" : id),
          ),
      ]),
    ).map((id) => ({
      ...menuItem(id, menu.value()),
      label: menuLabel(id, menu.value()),
    })),
  );
  const principalArtists = createMemo(() => browseArtists(library.artists(), library.albums()));

  const yearDomain = createMemo(() => {
    const values = [...(library.snapshot()?.albums ?? (library.demo ? library.albums() : []))];
    let low = Infinity,
      high = -Infinity;
    for (const album of values)
      if (album.year !== null) {
        low = Math.min(low, album.year);
        high = Math.max(high, album.year);
      }
    for (const source of ["local", "server"] as const) {
      const years = library.publicSnapshot(source)?.catalogueOnDemand?.years;
      if (years) {
        low = Math.min(low, years[0]);
        high = Math.max(high, years[1]);
      }
    }
    return Number.isFinite(low) ? ([low, high] as const) : ([0, 0] as const);
  });
  const filterOwner = createMemo(() => ({ session: library.session(), source: library.source() }));
  const [labelTitle, setLabelTitle] = createSignal("");
  const [moodTitle, setMoodTitle] = createSignal<{ id: string; label: string }>();
  const [runtime] = createResource(getRuntimeInfo);
  const airplay = () => airPlayRoute(runtime()?.capabilities);
  const navigationHost = browserNavigationHost();
  const navigation = createNavigation(
    navigationHost,
    (hash) => {
      const source = parseRoute(hash);
      if (
        source.kind === "section" &&
        source.section === "moods" &&
        source.moodLocation &&
        "id" in source.moodLocation
      ) {
        const title = moodTitle();
        if (title?.id === source.moodLocation.id) return title.label;
      }
      return navigationLabel(
        source,
        (section, collectionMenu) => menuLabel(collectionMenu ?? section, menu.value()),
        (source) => {
          if (source.kind === "artist")
            return library.artists().find((a) => a.reference === source.reference)?.name;
          if (source.kind === "album")
            return library.albums().find((a) => a.reference === source.reference)?.title;
          if (source.kind === "label") return labelTitle() || undefined;
          return library.player.current()?.reference === source.reference
            ? library.player.current()?.title
            : undefined;
        },
      );
    },
    filterOwner,
  );
  if (props.freshLogin) navigation.reset();
  const recognitionSupported = () =>
    runtime()?.capabilities?.includes("macos_shazam_v1") === true &&
    library.parental.available() &&
    !library.parental.status()?.policy.enabled;
  const recognitionAvailable = () => songRecognitionEnabled && recognitionSupported();
  const recognition = createRecognition({
    available: recognitionAvailable,
    visible: () => navigation.route().kind === "section" && navigation.section() === "identify",
    scope: () => library.source() + library.parental.viewScope(),
    owners: () =>
      (["local", "server"] as const).flatMap((source) => {
        const session = source === "local" ? library.localSession() : library.serverSession();
        return session && library.parental.available(source) ? [{ source, session }] : [];
      }),
    navigate: navigation.navigate,
  });
  const [collectionSettingsOpen, setCollectionSettingsOpen] = createSignal(false);
  const collectionsNeeded = createMemo(
    () =>
      !!navigation.collectionMenu() ||
      collectionSettingsOpen() ||
      menu.value().order.some(isCollectionMenuId),
  );
  const collectionDirectory = createCollectionMenuChoices(() => {
    const session = library.session();
    return session ? { session, source: library.source() } : false;
  }, collectionsNeeded);
  function setCollectionSettingsActive(active: boolean) {
    if (active && collectionsNeeded()) collectionDirectory.refresh();
    setCollectionSettingsOpen(active);
  }
  createEffect(() => {
    if (
      !collectionDirectory.identity() ||
      collectionDirectory.loading() ||
      collectionDirectory.error()
    )
      return;
    const current = menu.value(),
      next = reconcileCollectionMenus(current, collectionDirectory.rows());
    if (next !== current) menu.update(next);
  });
  const [globalQuery, setGlobalQuery] = createSignal("");
  createEffect(on(filterOwner, () => setGlobalQuery(""), { defer: true }));
  const [sidebarOpen, setSidebar] = createSignal(true);
  const sidebar = () => recognitionSupported() || sidebarOpen();
  const scopedFilters = createScopedFilters(
    () => navigation.collectionMenu() ?? navigation.section(),
    yearDomain,
    filterOwner,
  );
  const filters = createMemo(scopedFilters.value),
    setFilters = scopedFilters.set;
  function browseGenres(genres: readonly string[], fromBiography = false) {
    scopedFilters.select("genres", {
      mode: "none",
      query: "",
      countries: [],
      genre: undefined,
      genres,
    });
    navigation.navigate("#/genres", { resetScroll: true, fromBiography });
  }
  function browseAlbumYear(year: number, fromBiography = false) {
    scopedFilters.select("albums", selectAlbumYear(filters(), year), year);
    navigation.navigate("#/albums", { resetScroll: true, fromBiography });
  }
  const browseBiographyGenre = (genre: string) => browseGenres([genre], true);
  const browseBiographyYear = (year: number) => browseAlbumYear(year, true);

  const trackPaging = createTrackPaging(
    () => scopedFilters.forSection("tracks").query,
    () => library.trackSources(),
    () => browsing.value().trackPageSize,
  );
  const [selectedTag, setSelectedTag] = createSignal<readonly string[]>([]);
  const [tagOffset, setTagOffset] = createSignal(0);
  createEffect(() => {
    filterOwner();
    setSelectedTag([]);
    setTagOffset(0);
  });
  const [catalogReverse, setCatalogReverse] = useViewSession().control("catalogReverse");
  const catalogScope = () => navigation.collectionMenu() ?? navigation.section();
  const [albumsByDate, setAlbumsByDate] = useViewSession().control("albumsByDate");
  const [albumsDateDescending, setAlbumsDateDescending] =
    useViewSession().control("albumsDateDescending");
  const dateSortAvailable = () => catalogScope() === "albums";
  const dateSort = () => dateSortAvailable() && albumsByDate();
  const reverse = () =>
    dateSort() ? albumsDateDescending() : (catalogReverse()[catalogScope()] ?? false);
  const setReverse = (value: boolean) =>
    dateSort()
      ? setAlbumsDateDescending(value)
      : setCatalogReverse({ ...catalogReverse(), [catalogScope()]: value });
  const presentation = createCatalogPresentation(
    () => navigation.collectionMenu() ?? navigation.section(),
  );
  const coverFlow = () => presentation.value() === "cover-flow";
  const coverPositions = new Map<
    ReturnType<typeof catalogScope>,
    ReturnType<typeof createCoverPosition>
  >();
  let coverOwner = filterOwner();
  const coverPosition = () => {
    const owner = filterOwner();
    if (coverOwner !== owner) {
      coverOwner = owner;
      coverPositions.clear();
    }
    const scope = catalogScope();
    const saved = coverPositions.get(scope) ?? createCoverPosition();
    coverPositions.delete(scope);
    coverPositions.set(scope, saved);
    if (coverPositions.size > 128) coverPositions.delete(coverPositions.keys().next().value!);
    return saved;
  };
  const compact = () => presentation.value() === "list";
  const showGridControl = () =>
    supportsCoverFlow(catalogSection()) || catalogSection() === "countries";
  let preserveCatalogueLayout: CatalogueLayoutChange | undefined;
  const bindCatalogueLayout = (change: CatalogueLayoutChange) => {
    preserveCatalogueLayout = change;
    return () => {
      if (preserveCatalogueLayout === change) preserveCatalogueLayout = undefined;
    };
  };
  const changeCatalogueLayout: CatalogueLayoutChange = (apply, next) => {
    if (preserveCatalogueLayout) preserveCatalogueLayout(apply, next);
    else apply();
  };
  const selectPresentation = (next: CatalogPresentation) => {
    if (presentation.value() !== next) changeCatalogueLayout(() => presentation.select(next), next);
  };
  createEffect(() => notifications?.setTitle(navigation.label()));
  const current = navigation.route,
    section = navigation.section;
  const [homeReady, setHomeReady] = createSignal(false);
  createEffect(() => {
    const route = current();
    if (route.kind === "section" && route.section === "search") setGlobalQuery(route.query ?? "");
  });
  const activePage = (page: "settings" | "playback" | "mtv") =>
    current().kind === "section" && section() === page;
  createEffect(() => {
    if (activePage("mtv")) setMtvVisited(true);
  });
  const video = library.albumVideo;
  const videoArtist = () => {
    const album = video.current()?.album;
    return (
      album?.artistName ??
      library.artists().find((artist) => artist.reference === album?.artist)?.name
    );
  };
  const playbackAllowed = () => activePage("playback") && admittedRoute(current());
  const dspAlbum = () => {
    const route = current();
    return route.kind === "section" ? route.dspAlbum : undefined;
  };
  createEffect(
    on(
      video.launch,
      (launch) => {
        if (launch && !activePage("playback")) navigation.navigate("#/playback");
      },
      { defer: true },
    ),
  );
  const catalogSection = () => (navigation.collectionMenu() ? "albums" : section());
  const catalogCoverSection = () =>
    catalogueCoverSections.find((scope) => scope === catalogSection());
  const pagedCatalog = () =>
    !navigation.collectionMenu() &&
    (section() !== "countries" || !!library.localSession() || !!library.serverSession()) &&
    ["albums", "artists", "boxsets", "compilations", "countries", "genres", "composers"].includes(
      section(),
    ) &&
    (["local", "server"] as const).some(
      (source) => !!library.publicSnapshot(source)?.catalogueOnDemand,
    );
  const hasCatalogue = () =>
    pagedCatalog() ||
    (section() === "countries" ? principalArtists() : library.artists()).length > 0;
  const [demandCount, setDemandCount] = createSignal<number>();
  const [demandHistogram, setDemandHistogram] = createSignal<TrackHistogram>();
  const collectionTarget = createMemo(() => {
    const route = current();
    return route.kind === "section" && route.collectionMenu
      ? {
          error: collectionDirectory.error(),
          resolving: collectionDirectory.loading(),
          id: menu.value().collectionIds?.[route.collectionMenu],
          name: collectionMenuName(menu.value(), route.collectionMenu),
          label: menuLabel(route.collectionMenu, menu.value()),
        }
      : undefined;
  });
  const collectionRead = createCollectionAlbums(() => {
    const target = collectionTarget(),
      session = library.session(),
      source = library.source(),
      snapshot = library.publicSnapshot(source);
    return target?.id && target.name && session && admittedRoute(current())
      ? {
          id: target.id,
          name: target.name,
          session,
          source,
          albums: snapshot?.catalogueOnDemand ? [] : library.albums(),
          snapshot,
          policy: library.parental.viewScope(),
        }
      : false;
  });
  const catalogAlbums = () =>
    collectionTarget() ? (collectionRead.current() ?? []) : library.albums();
  const browseAlbums = createMemo(() =>
    catalogAlbumEditions(
      catalogAlbums(),
      catalogSection(),
      library.annotations,
      browsing.value().artistEditionView === "separate",
    ),
  );
  const catalogueHistogram = createMemo(() => {
    const value = filters();
    if (value.mode === "none") return { years: [], alphabet: [] };
    const artistView = current().kind === "section" && artistCatalog(catalogSection());
    const indexed = pagedCatalog();
    const cached = (row: { reference: string }) =>
      !indexed || !library.publicSnapshot(referenceSource(row.reference))?.catalogueOnDemand;
    const local = distributions(
      (artistView ? principalArtists() : library.artists()).filter(cached),
      browseAlbums().filter(cached),
      value,
      artistView,
      value.recentOnly ? recentNow() : 0,
    );
    const remote = indexed ? demandHistogram() : undefined;
    return remote ? mergeTrackHistograms([local, remote]) : indexed ? undefined : local;
  });
  const albumCatalog: AlbumCatalogControls = {
    navigation,
    get filters() {
      return filters();
    },
    get chronological() {
      return dateSort();
    },
    setFilters,
    get now() {
      return filters().recentOnly ? recentNow() : 0;
    },
    get compact() {
      return compact();
    },
    get reverse() {
      return reverse();
    },
    get coverFlow() {
      return coverFlow();
    },
    get coverSize() {
      return browsing.coverSize("albums");
    },
    get coverPosition() {
      return coverPosition();
    },
    bindCatalogueLayout,
    onDemandCount: setDemandCount,
    onDemandHistogram: setDemandHistogram,
  };
  const footer = createMemo(() =>
    footerTransport({
      podcast: !!library.podcast.episode(),
      radio: !!library.radio.station(),
    }),
  );
  const player = library.player;
  const playingAlbum = createMemo(() =>
    footer() === "catalog"
      ? playbackDisplay(player.current(), player.state(), player.queue())?.album
      : undefined,
  );
  const playbackArtworkPending = createPlaybackArtwork(library, playingAlbum);
  createEffect(() => {
    const ready = props.onStartupReady;
    if (!ready) return;
    if (
      current().kind === "section" &&
      section() === "home" &&
      (!homeReady() || playbackArtworkPending())
    )
      return;
    ready();
  });
  const relationsRoute: Route = { kind: "section", section: "relations" };
  const moodsRoute: Route = { kind: "section", section: "moods" };
  const moodLocation = () => {
    const route = current();
    return route.kind === "section" ? route.moodLocation : undefined;
  };
  const relationReference = () => {
    const route = current();
    return route.kind === "section" && route.section === "relations"
      ? route.relationReference
      : undefined;
  };
  // Keep the explorer mounted while its focus changes, within the current account scope.
  const pageRoute = createMemo(
    () => {
      const route = current();
      return {
        route:
          route.kind === "section" && route.section === "relations"
            ? relationsRoute
            : route.kind === "section" && route.section === "moods"
              ? moodsRoute
              : route,
        visibility: parentalPageScope(route, library.source, library.parental.viewScope),
      };
    },
    undefined,
    {
      equals: (before, after) =>
        before.route === after.route && before.visibility === after.visibility,
    },
  );
  const demandArtist = createDemandEntity("artists", () => {
    const route = current();
    return route.kind === "artist" ? route.reference : undefined;
  });
  const demandAlbum = createDemandEntity("albums", () => {
    const route = current();
    return route.kind === "album" ? route.reference : undefined;
  });
  const selectedArtist = createMemo(() => {
    const value = current();
    return value.kind === "artist"
      ? (library.artists().find((item) => item.reference === value.reference) ??
          demandArtist.current())
      : undefined;
  });
  const selectedAlbum = createMemo(() => {
    const value = current();
    return value.kind === "album"
      ? (library.albums().find((item) => item.reference === value.reference) ??
          demandAlbum.current())
      : undefined;
  });
  createEffect(() => {
    library.player.setTarget(
      selectedAlbum()?.reference ??
        selectedArtist()?.reference ??
        (["track", "label"].includes(current().kind)
          ? (current() as { reference: string }).reference
          : ""),
    );
  });
  const playShortcutReference = () =>
    contextualReference(
      library.player.target(),
      Array.from(document.querySelectorAll<HTMLButtonElement>("main [data-play-reference]")).map(
        (button) => ({
          reference: button.dataset.playReference ?? "",
          disabled: button.disabled,
          central: !!button.closest(".cover-flow-card.central"),
          visible: button.getClientRects().length > 0,
        }),
      ),
    );
  const [mediaKeysReady, setMediaKeysReady] = createSignal(false);
  const nativeMediaTitle = createMemo(() => {
    const player = library.player;
    return (
      (library.dvd.active() ? library.dvd.selection()?.media.name : undefined) ??
      (video.current() ? video.title() : undefined) ??
      library.podcast.episode()?.title ??
      library.radio.station()?.name ??
      player.current()?.title ??
      (player.queue().length || player.target() ? "Phémios" : null)
    );
  });
  const nativeMediaPlaying = createMemo(() =>
    library.dvd.active()
      ? library.dvd.playing()
      : video.current()
        ? video.status() === "playing"
        : library.podcast.episode()
          ? library.podcast.status() === "playing"
          : library.radio.station()
            ? library.radio.status() === "playing"
            : library.player.state().status === "playing",
  );
  const nativeMediaCanResume = createMemo(() => {
    const { player, radio, podcast } = library;
    if (library.dvd.active()) return !library.dvd.playing();
    if (video.current()) return ["paused", "ended"].includes(video.status());
    return (
      player.queue().length > 0 &&
      !radio.station() &&
      !podcast.episode() &&
      ["idle", "paused"].includes(player.state().status) &&
      player.canTogglePlayback()
    );
  });
  createEffect(() => {
    if (mediaKeysReady())
      void publishMediaKeys(nativeMediaTitle(), nativeMediaPlaying(), nativeMediaCanResume()).catch(
        console.error,
      );
  });
  onMount(() => {
    let mounted = true;
    if (isNative()) {
      void listenForMediaKeys((action) => {
        if (!mounted) return;
        if (action === "toggle" || action === "play" || action === "pause") {
          void toggleAudioShortcut(library, playShortcutReference(), { intent: action });
        } else void controlAudioShortcut(action, library);
      })
        .then((ready) => {
          if (mounted) setMediaKeysReady(ready);
        })
        .catch(console.error);
      void listenForDvdControls((input) => {
        if (mounted) void library.dvd.perform(input);
      }).catch(console.error);
    }
    onCleanup(() => {
      mounted = false;
      if (mediaKeysReady()) void publishMediaKeys(null, false).catch(console.error);
    });
    const recentClock = window.setInterval(
      () => setRecentNow(Math.floor(Date.now() / 1000)),
      60000,
    );
    onCleanup(() => window.clearInterval(recentClock));
    function key(event: KeyboardEvent) {
      if (event.defaultPrevented || props.onStartupReady) return;
      const action = shortcutForTarget(
        event,
        shortcuts.value(),
        event.target instanceof Element ? event.target : null,
      );
      if (!action || (action === "identify" && !recognitionAvailable())) return;
      event.preventDefault();
      const player = library.player;
      if (action === "search") globalSearchField?.focus({ preventScroll: true });
      else if (action === "identify") void recognition.start();
      else if (action === "advanced") navigation.navigate("#/advanced-search");
      else if (action === "settings") navigation.navigate("#/settings");
      else if (action === "playback") navigation.navigate("#/playback");
      else if (action === "queue") {
        if (section() === "playback") window.dispatchEvent(new Event("phemios-queue-toggle"));
      } else if (
        action === "mute" ||
        action === "stop" ||
        action === "next" ||
        action === "previous"
      ) {
        void controlAudioShortcut(action, library);
      } else if (!player.busy() && action === "toggle") {
        void toggleAudioShortcut(library, playShortcutReference());
      }
    }
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });
  const [externalError, setExternalError] = createSignal("");
  const externalClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (event.defaultPrevented || !link) return false;
    return activateExternalLink(
      {
        href: link.getAttribute("href") ?? "",
        button: event.button,
        preventDefault: () => event.preventDefault(),
      },
      isNative(),
      openExternalLink,
      setExternalError,
    );
  };
  const backLink = navigation.backLink;
  const backLabel = (link: NonNullable<ReturnType<typeof backLink>>) => {
    const origin = parseRoute(link.href);
    return origin.kind === "section" &&
      !(origin.section === "moods" && origin.moodLocation && "id" in origin.moodLocation)
      ? t(link.label)
      : link.label;
  };
  const relationsDetail = () => !!relationReference();
  const [biographyReturn, setBiographyReturn] = createSignal<BiographyReturn>();
  const closeBiography = () => (backLink()?.fromBiography ? biographyReturn() : undefined);
  const hasFilters = () => catalogRails(current());
  installNavigationApplicationControls({
    controls: library.applicationControls,
    route: current,
    navigate: (route) => navigation.navigate(route),
    allowed: parentalSectionAllowed,
    hasFilters,
    filters,
    setFilters,
    years: yearDomain,
    presentation: presentation.value,
    selectPresentation,
    coverFlow: () => supportsCoverFlow(catalogScope()),
    dateSortAvailable,
    dateSort,
    setDateSort: setAlbumsByDate,
    reverse,
    setReverse,
  });
  return (
    <div
      class="app"
      classList={{
        "sidebar-hidden": !sidebar(),
        "density-compact": catalogShellCompact(current().kind, section(), compact()),
      }}
      onContextMenu={(event) => event.preventDefault()}
      onAuxClick={externalClick}
      onClick={(event) => {
        if (externalClick(event)) return;
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const anchor =
          event.target instanceof Element ? event.target.closest("a[href^='#/']") : null;
        if (!anchor || anchor.getAttribute("target")) return;
        const href = anchor.getAttribute("href");
        if (anchor.hasAttribute("data-navigation-back")) {
          event.preventDefault();
          navigation.goBack();
        } else if (href) {
          const toggle = anchor.getAttribute("data-view-toggle");
          if (
            (toggle === "settings" || toggle === "playback" || toggle === "home") &&
            href === `#/${toggle}`
          ) {
            event.preventDefault();
            navigation.toggleSection(toggle);
          } else if (
            navigation.navigate(href, {
              fromBiography: anchor.hasAttribute("data-biography-link"),
              resetScroll: anchor.hasAttribute("data-navigation-top"),
            })
          )
            event.preventDefault();
        }
      }}
    >
      <header class="topbar">
        <Show
          when={recognitionSupported()}
          fallback={
            <button
              class="icon-button"
              aria-label={sidebar() ? t("Masquer la navigation") : t("Afficher la navigation")}
              aria-expanded={sidebar()}
              onClick={() => setSidebar(!sidebar())}
            >
              <Icon name="menu" />
            </button>
          }
        >
          <RecognitionButton
            disabled={!recognitionAvailable()}
            symbol={runtime()?.shazamSymbol}
            onStart={() => void recognition.start()}
          />
        </Show>
        <a class="wordmark" href="#/home" aria-label={t("Accueil")}>
          <BrandWordmark />
        </a>
        <CatalogSearch
          inputRef={(input) => (globalSearchField = input)}
          value={globalQuery()}
          onInput={setGlobalQuery}
          onSearch={(value) => {
            const route = navigation.route();
            const source =
              route.kind === "section" && route.section === "search" && collectionSearchInput(value)
                ? route.searchSource
                : undefined;
            navigation.navigate(
              `#/search?q=${encodeURIComponent(value)}${source ? `&source=${source}` : ""}`,
            );
          }}
        />
        <a
          class="server-button settings-button"
          href="#/settings"
          data-view-toggle="settings"
          aria-current={activePage("settings") ? "page" : undefined}
          aria-label={t("Paramètres")}
          title={t("Paramètres")}
        >
          <span
            class="server-indicator"
            classList={{
              online: library.connected(),
              unnecessary: !!library.localSession() && !library.serverSession(),
            }}
            aria-hidden="true"
          />
          <Icon name="gear" />
        </a>
        <NotificationBell />
        <HomeHeaderAvatar active={current().kind === "section" && section() === "home"} />
      </header>
      <Show when={sidebar()}>
        <aside class="sidebar" aria-label={t("Navigation principale")}>
          <SidebarNavigation
            items={visibleMenus()}
            current={navigation.collectionMenu() ?? section()}
          />
        </aside>
      </Show>
      <main
        id="content"
        data-restoring-scroll={navigationHost.restoring() ? "" : undefined}
        classList={{ "static-content": suppressContentSelection(navigation.route()) }}
      >
        <Show when={navigationHost.restoring()}>
          <div class="scroll-restore-loader">
            <PageLoader deferred />
          </div>
        </Show>
        <ParentalNotice />
        <Feedback message={externalError()} error onClose={() => setExternalError("")} />
        <Feedback message={browsing.error()} error />
        <Show
          when={needsCatalogPrompt(
            current(),
            library.artists().length,
            library.connected() || !!library.localSession(),
            library.busy(),
          )}
        >
          <LibraryConnectionPrompt onConfigure={() => navigation.navigate("#/settings")} />
        </Show>
        <StickyHeader shell>
          <Show when={hasFilters() && (hasCatalogue() || !!collectionTarget())}>
            <FilterBar
              resultCount={
                pagedCatalog()
                  ? demandCount()
                  : artistCatalog(catalogSection())
                    ? filterArtists(principalArtists(), library.albums(), filters()).length
                    : filterAlbums(
                        browseAlbums(),
                        library.artists(),
                        filters(),
                        filters().recentOnly ? recentNow() : 0,
                      ).length
              }
              value={filters()}
              setValue={setFilters}
              yearDomain={scopedFilters.yearDomain()}
              hasUnknownYear={pagedCatalog() || browseAlbums().some((album) => album.year === null)}
              histogram={catalogueHistogram()}
              countLabel={
                current().kind === "section" && artistCatalog(catalogSection())
                  ? t("artistes")
                  : "albums"
              }
            />
          </Show>
          <Show
            when={
              backLink() ||
              biographyReturn() ||
              (hasFilters() && (hasCatalogue() || collectionTarget()))
            }
          >
            <div class="catalog-tools">
              <Show
                when={!closeBiography() && biographyReturn()}
                fallback={
                  <Show when={backLink()}>
                    {(link) => (
                      <a
                        class="back"
                        href={link().href}
                        data-navigation-back
                        aria-label={t("Retour à {0}", backLabel(link()))}
                      >
                        <Icon name="back" /> {relationsDetail() ? t("Retour") : backLabel(link())}
                      </a>
                    )}
                  </Show>
                }
              >
                {(destination) => (
                  <button
                    type="button"
                    class="back metadata-link"
                    aria-label={t("Retour à {0}", destination().label)}
                    onClick={destination().back}
                  >
                    <Icon name="back" />
                    {destination().label}
                  </button>
                )}
              </Show>
              <Show when={closeBiography()}>
                {(reader) => (
                  <button
                    type="button"
                    class="icon-button quiet"
                    aria-label={t("Fermer la biographie")}
                    title={t("Fermer la biographie")}
                    onClick={reader().back}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </Show>
              <Show when={hasFilters() && catalogCoverSection()}>
                {(scope) => (
                  <LibraryCoverSize
                    preferences={browsing}
                    section={scope()}
                    disabled={!presentation.resizable()}
                  />
                )}
              </Show>
              <span>{library.busy() ? t("Synchronisation…") : ""}</span>
              <Show when={hasFilters()}>
                <CatalogActions
                  leading={
                    <Show when={catalogSection() === "albums"}>
                      <RecentAlbumsFilter
                        active={!!filters().recentOnly}
                        onToggle={() =>
                          setFilters({ ...filters(), recentOnly: !filters().recentOnly })
                        }
                      />
                      <Show when={dateSortAvailable()}>
                        <button
                          type="button"
                          class="icon-button album-date-sort"
                          aria-label={t("Trier par date de parution")}
                          title={t("Trier par date de parution")}
                          aria-pressed={dateSort()}
                          onClick={() =>
                            changeCatalogueLayout(() => setAlbumsByDate(!albumsByDate()))
                          }
                        >
                          <Icon name="calendar" />
                        </button>
                      </Show>
                    </Show>
                  }
                  presentations={
                    section() === "artists" ? (
                      <ArtistViewActions
                        value={browsing.value().artistView}
                        onChange={(artistView) => {
                          if (browsing.value().artistView !== artistView)
                            changeCatalogueLayout(() => browsing.update({ artistView }));
                        }}
                      />
                    ) : undefined
                  }
                  reverse={reverse()}
                  reverseLabel={
                    dateSort() ? t("Inverser l’ordre des dates de parution") : undefined
                  }
                  compact={compact()}
                  coverFlow={coverFlow()}
                  onReverse={() => setReverse(!reverse())}
                  onCompact={() =>
                    selectPresentation(showGridControl() || !compact() ? "list" : "grid")
                  }
                  onGrid={showGridControl() ? () => selectPresentation("grid") : undefined}
                  onCoverFlow={
                    current().kind === "section" && supportsCoverFlow(catalogSection())
                      ? () => selectPresentation("cover-flow")
                      : undefined
                  }
                >
                  <SelectionCollection
                    section={catalogSection() === "genres" ? "albums" : catalogSection()}
                    disabled={!!filters().recentOnly || !!collectionTarget()}
                    reason={
                      collectionTarget()
                        ? t("Gérez les critères de cette collection dans Collections.")
                        : filters().recentOnly
                          ? t(
                              "La création d’une collection depuis les ajouts récents n’est pas encore prise en charge.",
                            )
                          : undefined
                    }
                    filters={filters()}
                  />
                </CatalogActions>
              </Show>
            </div>
          </Show>
        </StickyHeader>
        <ConnectionNotice />
        <Show when={aedeDiagnostics.opened()}>
          <AedeDiagnosticDialog rows={aedeDiagnostics.rows()} onClose={aedeDiagnostics.close} />
        </Show>
        <Feedback error persistent message={library.error()} />
        <Show
          when={
            current().kind === "section" &&
            ![
              "artists",
              "albums",
              "boxsets",
              "compilations",
              "countries",
              "genres",
              "composers",
              "tracks",
              "tags",
              "labels",
              "radio",
              "concerts",
              "cd",
              "settings",
              "relations",
              "identify",
              "players",
            ].includes(section()) &&
            library.trackSources().length > 1
          }
        >
          <div class="choices library-source" aria-label={t("Origine des données personnelles")}>
            <For each={library.trackSources().map((row) => row.source)}>
              {(source) => (
                <button
                  aria-pressed={library.source() === source}
                  onClick={() => library.chooseSource(source)}
                >
                  {sourceLabel(source)}
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={!playbackAllowed() && pageRoute()} keyed>
          {({ route }) => (
            <ErrorBoundary
              fallback={(error) => (
                <div class="page">
                  <Feedback
                    error
                    persistent
                    message={`${t("Cette page est indisponible :")} ${String(error)}`}
                  />
                  <a href="#/artists">{t("Revenir aux artistes")}</a>
                </div>
              )}
            >
              <Show
                when={admittedRoute(route)}
                fallback={
                  <div class="page">
                    <AccountRecovery
                      source={
                        "reference" in route ? referenceSource(route.reference) : library.source()
                      }
                      error={library.parental.error(
                        "reference" in route ? referenceSource(route.reference) : library.source(),
                      )}
                      pending={
                        !library.parental.available(
                          "reference" in route
                            ? referenceSource(route.reference)
                            : library.source(),
                        )
                      }
                    />
                  </div>
                }
              >
                <Show when={route.kind === "section" && section() === "labels"}>
                  <LabelsPage query={filters().query} />
                </Show>
                <Show when={route.kind === "section" && section() === "identify"}>
                  <RecognitionPage
                    available={recognitionAvailable()}
                    state={recognition.state()}
                    onStart={() => void recognition.start()}
                    onCancel={recognition.stop}
                  />
                </Show>
                <Show
                  when={
                    route.kind === "section" &&
                    section() !== "labels" &&
                    section() !== "identify" &&
                    section() !== "mtv"
                  }
                >
                  <Show
                    when={[
                      "artists",
                      "albums",
                      "boxsets",
                      "compilations",
                      "countries",
                      "genres",
                      "composers",
                    ].includes(section())}
                    fallback={
                      <Show
                        when={section() === "tracks"}
                        fallback={
                          <Show
                            when={section() === "settings"}
                            fallback={
                              <Show
                                when={section() === "tags"}
                                fallback={
                                  <WorkspacePage
                                    qobuzAvailable={
                                      runtime()?.capabilities?.includes("qobuz_auth_v1") === true
                                    }
                                    tidalAvailable={
                                      runtime()?.capabilities?.includes("tidal_oauth_test_v1") ===
                                      true
                                    }
                                    tidalEntitlementsAvailable={
                                      runtime()?.capabilities?.includes("tidal_entitlements_v1") ===
                                      true
                                    }
                                    tidalCollectionAvailable={
                                      runtime()?.capabilities?.includes("tidal_collection_v1") ===
                                      true
                                    }
                                    tidalStatusAvailable={
                                      runtime()?.capabilities?.includes("tidal_status_v2")
                                        ? 2
                                        : runtime()?.capabilities?.includes("tidal_status_v1")
                                          ? 1
                                          : undefined
                                    }
                                    tidalCatalogueAvailable={
                                      runtime()?.capabilities?.includes("tidal_catalogue_v1") ===
                                      true
                                    }
                                    onHomeRecent={() => {
                                      scopedFilters.select("albums", { recentOnly: true });
                                      navigation.navigate("#/albums", { resetScroll: true });
                                    }}
                                    onNavigate={(hash) => navigation.navigate(hash)}
                                    moodNavigation={{
                                      location: moodLocation(),
                                      returnedTrack: navigation.returnedMoodTrack(),
                                      restoringScroll: navigationHost.restoring(),
                                      navigate: navigation.navigate,
                                      onTitle: setMoodTitle,
                                    }}
                                    searchQuery={route.kind === "section" ? route.query : undefined}
                                    searchSource={
                                      route.kind === "section" ? route.searchSource : undefined
                                    }
                                    relationReference={relationReference()}
                                    doctorReport={
                                      route.kind === "section" ? route.doctorReport : undefined
                                    }
                                    tidalAlbum={
                                      route.kind === "section" ? route.tidalAlbum : undefined
                                    }
                                    podcastShow={
                                      route.kind === "section" ? route.podcastShow : undefined
                                    }
                                    targetCollection={
                                      route.kind === "section" ? route.targetCollection : undefined
                                    }
                                    targetSource={
                                      route.kind === "section" ? route.targetSource : undefined
                                    }
                                    collectionCreation={
                                      route.kind === "section"
                                        ? route.collectionCreation
                                        : undefined
                                    }
                                    encyclopediaNavigation={{
                                      retainedBiography: navigation.retainedBiography(),
                                      onRetainBiography: navigation.retainBiography,
                                      onBiographyGenre: browseBiographyGenre,
                                      onBiographyYear: browseBiographyYear,
                                    }}
                                    collectionMenu={collectionTarget()}
                                    collectionRead={collectionRead}
                                    albumCatalog={albumCatalog}
                                    compact={compact()}
                                    onHomeGenre={(genre) => browseGenres([genre])}
                                    onHomeReady={
                                      props.onStartupReady ? () => setHomeReady(true) : undefined
                                    }
                                    section={section()}
                                    query={
                                      route.kind === "section" && route.collectionMenu
                                        ? filters().query
                                        : searchContext(section()).disabled
                                          ? ""
                                          : filters().query
                                    }
                                    onStatisticsBrowse={(selection) =>
                                      scopedFilters.select(selection.section, selection.filters)
                                    }
                                  />
                                }
                              >
                                <TagsPage
                                  query={filters().query}
                                  selected={selectedTag()}
                                  onSelect={(value) => {
                                    setSelectedTag(value);
                                    setTagOffset(0);
                                  }}
                                  offset={tagOffset()}
                                  setOffset={setTagOffset}
                                />
                              </Show>
                            }
                          >
                            <SettingsPage
                              menu={menu}
                              collectionChoices={collectionDirectory}
                              onNavigationActive={setCollectionSettingsActive}
                              tab={
                                route.kind === "section" ? (route.tab ?? "libraries") : "libraries"
                              }
                            />
                          </Show>
                        }
                      >
                        <TracksPage
                          query={filters().query}
                          filters={filters()}
                          onFilters={(value) => {
                            setFilters(value);
                            trackPaging.setOffset(0);
                          }}
                          reverse={reverse()}
                          onReverse={() => {
                            setReverse(!reverse());
                            trackPaging.setOffset(0);
                          }}
                          yearDomain={yearDomain()}
                          size={browsing.value().trackPageSize}
                          setSize={(size) => browsing.update({ trackPageSize: size })}
                          preferenceError={browsing.error()}
                          offset={trackPaging.offset()}
                          setOffset={trackPaging.setOffset}
                        />
                      </Show>
                    }
                  >
                    <Show
                      when={section() === "albums"}
                      fallback={
                        <LibraryPage
                          navigation={navigation}
                          onDemandCount={setDemandCount}
                          onDemandHistogram={setDemandHistogram}
                          artistView={browsing.value().artistView}
                          now={filters().recentOnly ? recentNow() : 0}
                          compact={compact()}
                          coverSize={browsing.coverSize(catalogCoverSection())}
                          section={section()}
                          filters={filters()}
                          setFilters={setFilters}
                          reverse={reverse()}
                          coverFlow={coverFlow()}
                          coverPosition={coverPosition()}
                          bindCatalogueLayout={bindCatalogueLayout}
                        />
                      }
                    >
                      <AlbumCatalog {...albumCatalog} />
                    </Show>
                  </Show>
                </Show>
                <Show when={route.kind === "artist"}>
                  <Show
                    when={selectedArtist()}
                    fallback={
                      <Show
                        when={demandArtist.loading()}
                        fallback={
                          <Show
                            when={demandArtist.error()}
                            fallback={<p class="empty">{t("Artiste introuvable.")}</p>}
                          >
                            {(message) => <Feedback error message={String(message())} />}
                          </Show>
                        }
                      >
                        <PageLoader />
                      </Show>
                    }
                  >
                    {(artist) => (
                      <ArtistPage
                        onBiographyNavigation={(value) => setBiographyReturn(value)}
                        retainedBiography={navigation.retainedBiography()}
                        onRetainBiography={navigation.retainBiography}
                        artist={artist()}
                        onBiographyGenre={browseBiographyGenre}
                        onBiographyYear={browseBiographyYear}
                        compact={compact() && section() !== "artists"}
                        onGenres={browseGenres}
                        onCountry={(country) => {
                          scopedFilters.select("countries", {
                            mode: "none",
                            query: "",
                            genre: undefined,
                            genres: [],
                            countries: [country],
                          });
                          navigation.navigate("#/countries", { resetScroll: true });
                        }}
                      />
                    )}
                  </Show>
                </Show>
                <Show when={route.kind === "album"}>
                  <Show
                    when={selectedAlbum()}
                    fallback={
                      <Show
                        when={demandAlbum.loading()}
                        fallback={
                          <Show
                            when={demandAlbum.error()}
                            fallback={<p class="empty">{t("Album introuvable.")}</p>}
                          >
                            {(message) => <Feedback error message={String(message())} />}
                          </Show>
                        }
                      >
                        <PageLoader />
                      </Show>
                    }
                  >
                    {(album) => (
                      <AlbumPage
                        album={album()}
                        contribute={route.kind === "album" ? route.contribute : undefined}
                        onGenres={browseGenres}
                        onCountry={(country) => {
                          scopedFilters.select("countries", {
                            mode: "none",
                            query: "",
                            genre: undefined,
                            genres: [],
                            countries: [country],
                          });
                          navigation.navigate("#/countries", { resetScroll: true });
                        }}
                        onEdition={(reference) =>
                          navigation.navigate("#/album/" + encodeURIComponent(reference), {
                            replace: true,
                            resetScroll: true,
                          })
                        }
                        onYear={browseAlbumYear}
                      />
                    )}
                  </Show>
                </Show>
                <Show when={route.kind === "label"}>
                  <LabelPage
                    navigation={navigation}
                    reference={(route as { reference: string }).reference}
                    onTitle={setLabelTitle}
                    onBiographyGenre={browseBiographyGenre}
                    onBiographyYear={browseBiographyYear}
                    onBiographyNavigation={(value) => setBiographyReturn(value)}
                    retainedBiography={navigation.retainedBiography()}
                    onRetainBiography={navigation.retainBiography}
                  />
                </Show>
                <Show when={route.kind === "track"}>
                  <TrackPage
                    reference={(route as { reference: string }).reference}
                    discover={(route as Extract<Route, { kind: "track" }>).discover}
                    onNavigate={(hash) => navigation.navigate(hash)}
                    onBrowse={(target) => {
                      scopedFilters.select(target.section, {
                        mode: target.year === undefined ? "none" : "years",
                        ...(target.year === undefined
                          ? {}
                          : { years: [target.year, target.year] as const }),
                        query: target.section === "genres" ? "" : target.query,
                        countries: [],
                        genre: undefined,
                        genres: target.section === "genres" ? [target.query] : [],
                        includeUnknownYear: target.year === undefined,
                      });
                      navigation.navigate(`#/${target.section}`, { resetScroll: true });
                    }}
                  />
                </Show>
                <Show
                  when={
                    route.kind === "work" ||
                    route.kind === "recording" ||
                    route.kind === "release-group" ||
                    route.kind === "contributor" ||
                    route.kind === "participations"
                      ? route
                      : undefined
                  }
                >
                  {(item) => (
                    <MusicEntityPage
                      kind={item().kind}
                      reference={item().reference}
                      trackReference={item().trackReference}
                    />
                  )}
                </Show>
                <Show when={route.kind === "not-found"}>
                  <div class="empty">
                    <h1>{t("Page introuvable")}</h1>
                    <a href="#/artists">{t("Revenir aux artistes")}</a>
                  </div>
                </Show>
              </Show>
            </ErrorBoundary>
          )}
        </Show>
        <Show when={playbackAllowed() || !!video.current()}>
          <ErrorBoundary
            fallback={(failure) => (
              <Show when={playbackAllowed()}>
                <Feedback
                  error
                  persistent
                  message={`${t("Cette page est indisponible :")} ${String(failure)}`}
                />
              </Show>
            )}
          >
            <PlaybackPage
              dspAlbum={dspAlbum()}
              onYear={browseAlbumYear}
              visible={playbackAllowed()}
              videoArtist={videoArtist()}
            />
          </ErrorBoundary>
        </Show>
        <Show when={mtvVisited()}>
          <MtvPage visible={activePage("mtv")} />
        </Show>
      </main>
      <Show when={!library.dvd.active()} fallback={<DvdPlayerBar />}>
        <Show
          when={video.current()}
          fallback={
            <Show
              when={footer() === "podcast"}
              fallback={
                <Show
                  when={footer() === "radio"}
                  fallback={<PlayerBar airplay={airplay()} playbackView={activePage("playback")} />}
                >
                  <RadioPlayerBar playbackView={activePage("playback")} />
                </Show>
              }
            >
              <PodcastPlayerBar playbackView={activePage("playback")} />
            </Show>
          }
        >
          {(selection) => (
            <VideoPlayerBar
              audioStatus={() => <AudioChainIndicator />}
              player={video}
              receivers={
                airPlayPresentation(airplay()) ? (
                  <ReceiverActions
                    airplay={
                      <AirPlayControl
                        route={airplay() === "sender" ? "sender" : "presentation"}
                        presentationOnly
                      />
                    }
                    chromecast={<ChromecastControl video nativePresentation />}
                  />
                ) : undefined
              }
              artwork={
                <CatalogueArtwork reference={selection().album.reference} fallbackIcon="video" />
              }
              queue={library.player}
              selection={selection()}
              artist={videoArtist()}
              playbackView={playbackAllowed()}
            />
          )}
        </Show>
      </Show>
      <ApplicationFeedback />
      <NotificationToasts />
    </div>
  );
}
