import { TagEditorPage } from "./TagEditorPage";
import { PhysicalCollectionPage } from "./PhysicalCollectionPage";
import { GlobalSearchPage } from "./GlobalSearchPage";
import { HomePage } from "./HomePage";
import { FavouritesPage } from "./FavouritesPage";
import { CollectionMenuPage } from "./CollectionMenuPage";
import type { AlbumCatalogControls } from "./AlbumCatalog";
import type { createCollectionAlbums } from "../library/collection-albums";
import { useLibrary } from "../library/context";
import { EmptyState } from "../components/EmptyState";
import { PageLoader } from "../components/PageLoader";
import { EncyclopediaPage } from "./EncyclopediaPage";
import type { BiographyReaderNavigation } from "../library/biography-navigation";
import { AchievementsPage } from "./AchievementsPage";
import { AdvancedSearchPage } from "./AdvancedSearchPage";

import { Switch, Match, lazy, Suspense, Show, createMemo } from "solid-js";
import { t } from "../i18n";
const CdPage = lazy(() => import("./CdPage").then((module) => ({ default: module.CdPage })));
// This small view must remain available without a second module fetch after shell startup.
import { ConcertsPage } from "./ConcertsPage";
import { PlaylistsPage } from "./PlaylistsPage";
import type { MoodNavigation } from "./MoodsPage";
const MoodsPage = lazy(() =>
  import("./MoodsPage").then((module) => ({ default: module.MoodsPage })),
);
import { type DoctorReport, type Section } from "../navigation/routes";
import { RatedPage } from "./RatedPage";
import { StreamingPage } from "./StreamingPage";
import { qobuzAccount, testTidalConnection, tidalCollection } from "../platform/desktop";
import { PodcastsPage } from "./PodcastsPage";
import { RadioPage } from "./RadioPage";
import { DoctorPage } from "./DoctorPage";
import { StatisticsPage } from "./StatisticsPage";
import { RelationsPage } from "./RelationsPage";
import { PersonalPage } from "./PersonalPage";
import { CollectionWorkshopPage } from "./CollectionWorkshopPage";
import { FoldersPage } from "./FoldersPage";
import { PlayersPage } from "./PlayersPage";
import { AnalysisPage } from "./AnalysisPage";
/** Section services stay reactive while navigation keeps the same workspace owner. */
export function WorkspacePage(props: {
  qobuzAvailable?: boolean;
  tidalAvailable?: boolean;
  tidalCollectionAvailable?: boolean;
  tidalCatalogueAvailable?: boolean;
  tidalEntitlementsAvailable?: boolean;
  tidalStatusAvailable?: 1 | 2 | undefined;
  collectionMenu?:
    | {
        error?: string | undefined;
        resolving?: boolean;
        id?: string | undefined;
        name: string | undefined;
        label: string;
      }
    | undefined;
  collectionRead: ReturnType<typeof createCollectionAlbums>;
  albumCatalog: AlbumCatalogControls;
  section: Section;
  searchQuery?: string | undefined;
  searchSource?: "local" | "server" | undefined;
  podcastShow?: string | undefined;
  tidalAlbum?: string | undefined;
  doctorReport?: DoctorReport | undefined;
  relationReference?: string | undefined;
  targetCollection?: string | undefined;
  targetSource?: "local" | "server" | undefined;
  collectionCreation?: "workshop" | "classic" | undefined;
  onNavigate?: (hash: string) => void;
  moodNavigation: MoodNavigation;
  query: string;
  compact: boolean;
  onHomeGenre?: (genre: string) => void;
  onHomeReady?: (() => void) | undefined;
  onHomeRecent?: (() => void) | undefined;
  encyclopediaNavigation: Omit<BiographyReaderNavigation, "onBiographyNavigation">;
  onStatisticsBrowse: Parameters<typeof StatisticsPage>[0]["onBrowse"];
}) {
  const library = useLibrary();
  const streamingOwner = createMemo(
    () => {
      if (!props.tidalCollectionAvailable && !props.qobuzAvailable) return undefined;
      const source = library.source();
      const value = library.session();
      if (
        !value?.nativeSession ||
        !library.parental.available(source) ||
        library.parental.status(source)?.policy.enabled ||
        (value.account.role !== "admin" && value.account.role !== "user")
      )
        return undefined;
      return { source, session: value.nativeSession };
    },
    undefined,
    { equals: (a, b) => a?.source === b?.source && a?.session === b?.session },
  );
  const tidal = createMemo(() => {
    const owner = streamingOwner();
    return props.tidalCollectionAvailable && owner
      ? tidalCollection(
          owner.source,
          owner.session,
          props.tidalStatusAvailable,
          props.tidalEntitlementsAvailable,
        )
      : undefined;
  });
  const qobuz = createMemo(() => {
    const owner = streamingOwner();
    return props.qobuzAvailable && owner ? qobuzAccount(owner.source, owner.session) : undefined;
  });
  return (
    <Suspense
      fallback={
        props.section === "players" ? (
          <PageLoader label={t("Détection des lecteurs…")} />
        ) : (
          <PageLoader />
        )
      }
    >
      <Switch>
        <Match when={props.section === "physical"}>
          <PhysicalCollectionPage />
        </Match>
        <Match when={props.section === "search"}>
          <GlobalSearchPage
            query={props.searchQuery ?? ""}
            initialSource={props.searchSource}
            tidal={props.tidalCatalogueAvailable ? tidal() : undefined}
            onNavigate={(hash) => props.onNavigate?.(hash)}
          />
        </Match>
        <Match when={props.section === "home"}>
          <HomePage
            onNavigate={(hash) => props.onNavigate?.(hash)}
            onGenre={props.onHomeGenre}
            onRecentAlbums={props.onHomeRecent}
            onStartupReady={props.onHomeReady}
          />
        </Match>
        <Match when={props.collectionMenu}>
          {(target) => (
            <CollectionMenuPage
              target={target()}
              catalog={props.albumCatalog}
              read={props.collectionRead}
            />
          )}
        </Match>
        <Match when={props.section === "encyclopedia"}>
          <EncyclopediaPage query={props.query} {...props.encyclopediaNavigation} />
        </Match>
        <Match when={props.section === "achievements"}>
          <AchievementsPage />
        </Match>
        <Match when={props.section === "advanced-search"}>
          <AdvancedSearchPage onNavigate={(hash) => props.onNavigate?.(hash)} />
        </Match>
        <Match when={props.section === "playlists"}>
          <PlaylistsPage query={props.query} />
        </Match>
        <Match when={props.section === "moods"}>
          <MoodsPage query={props.query} navigation={props.moodNavigation} />
        </Match>
        <Match when={props.section === "rated"}>
          <RatedPage query={props.query} />
        </Match>
        <Match when={props.section === "streaming"}>
          <StreamingWorkspace
            qobuz={qobuz()}
            qobuzUnavailable={
              props.qobuzAvailable && !qobuz()
                ? t("Connectez-vous à Aède avec un compte autorisé pour utiliser Qobuz.")
                : undefined
            }
            test={props.tidalAvailable}
            collection={props.tidalCollectionAvailable}
            tidalCatalogue={props.tidalCatalogueAvailable}
            tidalLibrary={tidal()}
            tidalAlbum={props.tidalAlbum}
            onNavigate={props.onNavigate}
          />
        </Match>
        <Match when={props.section === "podcasts"}>
          <Show
            when={library.parental.podcastsAllowed()}
            fallback={
              <EmptyState icon="podcast">
                {t("L’accès aux podcasts est interdit pour ce compte.")}
              </EmptyState>
            }
          >
            <PodcastsPage query={props.query} initialShow={props.podcastShow} />
          </Show>
        </Match>
        <Match when={props.section === "cd"}>
          <CdPage />
        </Match>
        <Match when={props.section === "concerts"}>
          <ConcertsPage query={props.query} />
        </Match>
        <Match when={props.section === "radio"}>
          <Switch>
            <Match when={library.parental.radioAllowed()}>
              <RadioPage query={props.query} />
            </Match>
            <Match when={!library.parental.radioAllowed()}>
              <EmptyState icon="radio">
                {t("L’accès aux radios est interdit pour ce compte.")}
              </EmptyState>
            </Match>
          </Switch>
        </Match>
        <Match when={props.section === "doctor"}>
          <DoctorPage report={props.doctorReport} />
        </Match>
        <Match when={props.section === "statistics"}>
          <StatisticsPage onBrowse={props.onStatisticsBrowse} />
        </Match>
        <Match when={props.section === "relations"}>
          <RelationsPage
            reference={props.relationReference}
            onNavigate={(hash) => props.onNavigate?.(hash)}
          />
        </Match>
        <Match when={props.section === "tag-editor"}>
          <TagEditorPage />
        </Match>
        <Match when={props.section === "analysis"}>
          <AnalysisPage query={props.query} />
        </Match>
        <Match when={props.section === "folders"}>
          <FoldersPage />
        </Match>
        <Match when={props.section === "players"}>
          <PlayersPage />
        </Match>
        <Match when={props.section === "favourites"}>
          <FavouritesPage query={props.query} onNavigate={(hash) => props.onNavigate?.(hash)} />
        </Match>
        <Match when={props.section === "collections" && props.collectionCreation}>
          <CollectionWorkshopPage
            initialMode={props.collectionCreation ?? "workshop"}
            onNavigate={(hash) => props.onNavigate?.(hash)}
          />
        </Match>
        <Match when={["collections", "history"].includes(props.section)}>
          <PersonalPage
            section={props.section}
            query={props.query}
            initialCollection={props.targetCollection}
            initialSource={props.targetSource}
            catalogCompact={props.compact}
            onNavigate={(hash) => props.onNavigate?.(hash)}
          />
        </Match>
      </Switch>
    </Suspense>
  );
}

function StreamingWorkspace(props: {
  qobuz?: ReturnType<typeof qobuzAccount> | undefined;
  qobuzUnavailable?: string | undefined;
  test?: boolean | undefined;
  collection?: boolean | undefined;
  tidalCatalogue?: boolean | undefined;
  tidalLibrary?: ReturnType<typeof tidalCollection> | undefined;
  tidalAlbum?: string | undefined;
  onNavigate?: ((hash: string) => void) | undefined;
}) {
  const library = useLibrary();
  const account = () => library.session();
  return (
    <Show
      when={props.collection}
      fallback={
        <StreamingPage
          qobuz={props.qobuz}
          qobuzUnavailable={props.qobuzUnavailable}
          testTidal={props.test ? testTidalConnection : undefined}
        />
      }
    >
      <Show
        when={props.tidalLibrary}
        keyed
        fallback={
          <StreamingPage
            qobuz={props.qobuz}
            qobuzUnavailable={props.qobuzUnavailable}
            tidalUnavailable={
              account()
                ? t("TIDAL est indisponible pour ce compte Phémios.")
                : t("Connectez-vous à Aède pour afficher votre collection TIDAL.")
            }
          />
        }
      >
        {(service) => (
          <StreamingPage
            qobuz={props.qobuz}
            qobuzUnavailable={props.qobuzUnavailable}
            tidalLibrary={service}
            tidalCatalogue={props.tidalCatalogue}
            tidalAlbum={props.tidalAlbum}
            onNavigate={props.onNavigate}
            capture={library.mediaDsp.relay()}
            beforePlayerOpen={library.prepareStreaming}
            suspendPlayer={library.streamingSuspended()}
            audioActive={
              library.dvd.playing() ||
              library.albumVideo.transportPlaying() ||
              library.albumVideo.status() === "loading" ||
              [
                library.player.state().status,
                library.radio.status(),
                library.podcast.status(),
              ].some((status) => status === "playing" || status === "connecting")
            }
          />
        )}
      </Show>
    </Show>
  );
}
