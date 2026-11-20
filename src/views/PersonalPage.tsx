import { CollectionCardView } from "../components/CollectionCardView";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { createCardLayoutRetention } from "../navigation/catalog-presentation";
import { sourceCapabilities } from "../library/album-visibility";
import { HistoryExternalRow } from "../components/HistoryExternalRow";
import { HistoryTrackRow } from "../components/HistoryTrackRow";
import { HistoryNowPlaying } from "../components/HistoryNowPlaying";
import { useViewSession } from "../navigation/ViewSession";
import { collectionHref, validCollectionId } from "../navigation/collection-menu";
import { CollectionEditor } from "../components/CollectionEditor";
import { CollectionFreezeToggle } from "../components/CollectionFreezeToggle";
import { CollectionMode } from "../components/CollectionMode";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createManualCollection, readCollectionSummary } from "../library/collection-content";
import { Pagination } from "../components/Pagination";
import { TrackPageSize } from "../components/TrackPageSize";
import { pageSizes } from "../library/tool-preferences";
import { collectionCardCovers } from "../library/collection-card-actions";
import { CollectionManagerToolbar } from "../components/CollectionManagerToolbar";
import { CollectionCoverActions } from "../components/CollectionCoverActions";
import { PageLoader } from "../components/PageLoader";
import { CoverPlay } from "../components/CoverPlay";
import { historyTrackAction } from "../library/history-actions";
import { currentHistoryListen, historyIsAudibleOrPaused } from "../library/history-current";
import { radioTrackTitle } from "../radio/now-playing";
import { createTrackLyrics } from "../library/track-lyrics";
import { createTimedLyricPlayback } from "../library/lyrics";
import { readCatalogueReferences } from "../library/catalogue-references";
import { engineReference } from "../library/sources";
import { AccountNotice } from "../components/AccountNotice";
import { collectionDuration } from "../library/detail-format";
import { StickyHeader } from "../components/StickyHeader";
import { Feedback } from "../components/Feedback";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { RenameCollection } from "../components/RenameCollection";
import { DeleteCollection } from "../components/DeleteCollection";
import { EmptyState } from "../components/EmptyState";
import { locale } from "../i18n";
import { t } from "../i18n";
import { batch, createSignal, createEffect, createMemo, on, For, Show } from "solid-js";
import { HistoryReset } from "../components/HistoryReset";
import { CollectionAlbums } from "../components/CollectionAlbums";
import { useLibrary } from "../library/context";
import type { Album } from "../library/types";
import { normalizeName } from "../library/filtering";
import { JobControls } from "../components/JobControls";
import { M3UExport, downloadM3U, type M3UFile } from "../components/M3UExport";
import { hasWebServices, readPodcastFeed, requestAede } from "../platform/desktop";
import { historyPodcastEpisode } from "../podcasts/history-replay";
import { parsePodcastFeed } from "../podcasts/feed";
import { validStationUuid } from "../radio/directory";
import { createPersonalReads, type HistoryRow } from "../library/personal-reads";
import { createPersonalActions } from "../library/personal-actions";
import { createSavedCollection } from "../library/collection-save";
import { sectionIcon, type Section } from "../navigation/routes";
interface Collection {
  release_refs?: string[];
  favourite?: boolean;
  listen_later?: boolean;
  album_count?: number;
  track_count?: number;
  kind?: "smart" | "manual";
  revision?: string;
  member_count?: number;
  can_restore_rule?: boolean;
  id?: string;
  name: string;
  expression: string;
  duration_ms?: number;
}
interface Playlist {
  id: string;
  name: string;
  track_count: number;
  duplicates?: number;
}
/** Existing owner-scoped services, with explicit save and download actions. */
export function PersonalPage(props: {
  section: Section;
  query: string;
  catalogCompact: boolean;
  onNavigate: (hash: string) => void;
  initialCollection?: string | undefined;
  initialSource?: "local" | "server" | undefined;
}) {
  const library = useLibrary(),
    [editingCollection, setEditingCollection] = createSignal(false),
    [name, setName] = createSignal(""),
    [collectionsReverse, setCollectionsReverse] = useViewSession().control("collectionsReverse"),
    [collectionsCompact, setCollectionsCompact] = useViewSession().control("collectionsCompact"),
    [collectionsKind, setCollectionsKind] = useViewSession().control("collectionsKind"),
    [expression, setExpression] = createSignal(""),
    [collectionKind, setCollectionKind] = createSignal("smart"),
    [freezeAtCreation, setFreezeAtCreation] = createSignal(false),
    [editedCollection, setEditedCollection] = createSignal(""),
    [selected, setSelected] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [replayError, setReplayError] = createSignal(""),
    [replayPending, setReplayPending] = createSignal(false),
    [coverFeedback, setCoverFeedback] = createSignal({ message: "", error: false }),
    [saving, setSaving] = createSignal(false),
    [legacyCollection, setLegacyCollection] = createSignal<{ name: string }>(),
    [offset, setOffset] = createSignal(0),
    [historySize, setHistorySize] = useViewSession().control("historySize");
  const openExternalVisits = new Set<string>();
  const pageSize = () => (props.section === "history" ? historySize() : 50);
  let nameInput: HTMLInputElement | undefined;
  let historyResults: HTMLDivElement | undefined;
  const goToPage = (next: number) => {
    if (props.section === "history" && historyResults) historyResults.scrollTop = 0;
    setOffset(next);
  };
  const actions = createPersonalActions(
    () => props.section,
    library.session,
    library.source,
    () => {
      setOffset(0);
      setSelected("");
      setMessage("");
      setReplayError("");
      setReplayPending(false);
      openExternalVisits.clear();
      setCoverFeedback({ message: "", error: false });
      setEditingCollection(false);
      setCollectionKind("smart");
      setFreezeAtCreation(false);
      setEditedCollection("");
      setName("");
      setExpression("");
      setLegacyCollection(undefined);
      setSaving(false);
    },
  );
  createEffect(
    on(
      () => [props.initialSource, props.section] as const,
      ([source, section]) => {
        if (source && section === "collections") library.chooseSource(source);
      },
    ),
  );
  const target = createDiagnosticRead(
    () => {
      const owner = library.session(),
        source = library.source();
      return props.section === "collections" &&
        props.initialCollection &&
        owner &&
        (!props.initialSource || props.initialSource === source)
        ? { id: props.initialCollection, source, owner }
        : false;
    },
    (scope, admission) =>
      readCollectionSummary(scope.id, scope.source, scope.owner, admission.current),
  );
  function replayRadio(visit: NonNullable<HistoryRow["radio"]>) {
    if (!hasWebServices() || !library.parental.radioAllowed() || !validStationUuid(visit.station))
      return;
    setReplayError("");
    const station = library.radio.station();
    void library.radio.start(
      station?.uuid === visit.station
        ? station
        : { uuid: visit.station, name: visit.name, country: "", codec: "", bitrate: 0, tags: "" },
    );
  }

  async function replayPodcast(visit: NonNullable<HistoryRow["podcast"]>, episode: string) {
    if (replayPending() || !hasWebServices() || !library.parental.podcastsAllowed()) return;
    const current = actions.capture();
    setReplayPending(true);
    setReplayError("");
    try {
      const playing = library.podcast.podcast();
      const scope = library.externalListening.currentOwner("podcast");
      const feeds = [
        ...library.podcastListened.positions().map((row) => row.podcast),
        ...library.podcastSubscriptions.feeds(),
      ];
      if (playing && scope?.owner === library.session() && scope?.source === library.source())
        feeds.push(playing);
      const target = await historyPodcastEpisode(
        visit.feed,
        episode,
        feeds.filter((feed) => library.parental.podcastAllowed(feed.url)),
        async (url) =>
          current() && library.parental.podcastAllowed(url)
            ? parsePodcastFeed(await readPodcastFeed(url), url)
            : undefined,
      );
      if (!current()) return;
      if (!target || !library.parental.podcastAllowed(target.feed.url)) {
        setReplayError(t("Impossible de retrouver cet épisode sur cet appareil."));
        return;
      }
      await library.podcast.start(target.feed, target.episode);
    } catch {
      if (current()) setReplayError(t("Impossible de retrouver cet épisode sur cet appareil."));
    } finally {
      if (current()) setReplayPending(false);
    }
  }
  const [podcastHistorySupport, setPodcastHistorySupport] = createSignal<{
    owner: NonNullable<ReturnType<typeof library.session>>;
    source: ReturnType<typeof library.source>;
    available: boolean;
  }>();
  const outdatedPodcastHistory = () => {
    const support = podcastHistorySupport();
    return (
      !!support &&
      !support.available &&
      support.owner === library.session() &&
      support.source === library.source()
    );
  };
  const reads = createPersonalReads(
    () => props.section,
    library.session,
    offset,
    async (path, query, owner, source) => {
      if (path === "/api/me/v1/history" && source) {
        const capabilities = await sourceCapabilities(source, owner);
        const podcastHistory = capabilities.includes("podcast_history_v1");
        if (owner === library.session() && source === library.source())
          setPodcastHistorySupport({ owner, source, available: podcastHistory });
        query = {
          ...query,
          ...(capabilities.includes("radio_history_v1") ? { radio: "true" } : {}),
          ...(podcastHistory ? { podcast: "true" } : {}),
          ...(capabilities.includes("video_history_v1") ? { video: "true" } : {}),
        };
      }
      return requestAede(path, query, "GET", null, source, owner);
    },
    {
      source: library.source,
      historySize,
      collectionKind: collectionsKind,
      scope: library.parental.viewScope,
      enabled: () => !props.initialCollection || !!target.error(),
    },
  );
  const page = () => reads.page()?.data;
  createEffect(() => {
    const recovered = reads.recoveryOffset();
    if (recovered !== undefined) setOffset(recovered);
  });
  const openedCollection = () => (props.initialCollection ? target.current() : legacyCollection());
  const browsing = () => !openedCollection() && !target.loading();
  const history = reads.history;
  const legacyReleases = createMemo(() =>
    JSON.stringify([
      ...new Set(
        history().flatMap((row) =>
          row.release &&
          (row.album === undefined || row.artist === undefined || row.artists === undefined)
            ? [row.release]
            : [],
        ),
      ),
    ]),
  );
  const legacyHistoryAlbums = createDiagnosticRead(
    () => {
      const refs = JSON.parse(legacyReleases()) as string[];
      if (!refs.length) return false;
      const source = library.source();
      const owner = library.session();
      const snapshot = library.publicSnapshot(source);
      return owner && snapshot?.catalogueOnDemand ? { source, owner, snapshot, refs } : false;
    },
    (held, admission) =>
      readCatalogueReferences(
        "albums",
        held,
        held.refs.map((ref) => engineReference(ref, held.source)),
        admission.current,
      ),
  );
  const historyAlbums = createMemo<ReadonlyMap<string, Album>>(() => {
    if (legacyReleases() === "[]") return new Map();
    return new Map(
      [...library.albums(), ...(legacyHistoryAlbums.current() ?? [])].map((row) => [
        row.reference,
        row,
      ]),
    );
  });
  const historyArtists = createMemo<ReadonlyMap<string, string>>(() => {
    if (legacyReleases() === "[]") return new Map();
    return new Map(library.artists().map((artist) => [artist.reference, artist.name]));
  });
  function historyDetails(row: HistoryRow): HistoryRow {
    if (
      !row.release ||
      (row.artist !== undefined && row.album !== undefined && row.artists !== undefined)
    )
      return row;
    const album = historyAlbums().get(row.release);
    if (!album) return row;
    const albumArtist = album.artistName ?? historyArtists().get(album.artist ?? "");
    const artist = row.artist === undefined ? albumArtist : row.artist;
    return {
      ...row,
      artist,
      artists:
        row.artists ??
        (album.artist && artist && artist === albumArtist
          ? [{ reference: album.artist, name: artist }]
          : undefined),
      album: row.album === undefined ? album.title : row.album,
    };
  }
  const videoListen = () => {
    const video = library.albumVideo.current();
    return currentHistoryListen({
      status: library.albumVideo.status(),
      owner: video?.owner,
      session: library.session(),
      item: video && {
        title: library.albumVideo.title(),
        album: video.album,
        artist:
          video.album.artistName ||
          library.artists().find((row) => row.reference === video.album.artist)?.name,
      },
    });
  };
  const externalKind = (): "radio" | "podcast" | undefined => {
    if (library.podcast.episode() && historyIsAudibleOrPaused(library.podcast.status()))
      return "podcast";
    if (library.radio.station() && historyIsAudibleOrPaused(library.radio.status())) return "radio";
  };
  const externalListen = () => {
    const kind = externalKind();
    if (videoListen() || !kind) return;
    const transport = library[kind];
    const scope = library.externalListening.currentOwner(kind);
    const episode = library.podcast.episode();
    const station = library.radio.station();
    const title = kind === "podcast" ? episode?.title : station?.name;
    const track = library.radioTrack();
    return currentHistoryListen({
      status: transport.status(),
      owner: scope?.source === library.source() ? scope?.owner : undefined,
      session: library.session(),
      item: title
        ? {
            kind,
            title,
            context:
              kind === "podcast"
                ? library.podcast.podcast()?.title
                : track
                  ? radioTrackTitle(track)
                  : undefined,
            paused: transport.status() === "paused",
            resume: () => void transport.resume(),
          }
        : undefined,
    });
  };
  const listening = () =>
    !videoListen() && !externalKind()
      ? currentHistoryListen({
          item: library.player.current(),
          owner: library.sessionFor(library.player.current()?.reference ?? ""),
          session: library.session(),
          status: library.player.visualState().status,
        })
      : undefined;
  const words = createTrackLyrics({
    timing: library.lyricsTiming,
    reference: () => (props.section === "history" ? (listening()?.reference ?? "") : ""),
    available: () => undefined,
    session: library.session,
    jobs: library.tasks.jobs,
    detail: true,
  });
  const { cue } = createTimedLyricPlayback(words.lyrics, library.player.seekPosition);
  const refreshAfterWrite = reads.refetchAfterWrite;
  const album = () => library.albums().find((item) => item.reference === selected());
  const matches = (value: string) => normalizeName(value).includes(normalizeName(props.query));
  const collections = () => {
    const rows = ((page()?.items as Collection[] | undefined) ?? []).filter((row) =>
      matches(`${row.name} ${row.expression}`),
    );
    return collectionsReverse() ? rows.reverse() : rows;
  };
  async function save() {
    const session = library.session(),
      source = library.source();
    if (!session || session.account.role === "auditor" || saving()) return;
    const isCurrent = actions.capture();
    setSaving(true);
    setMessage("");
    try {
      if (collectionKind() === "manual")
        await createManualCollection(name(), source, session, isCurrent);
      else await createSavedCollection(name(), expression(), isCurrent, source, freezeAtCreation());
      if (!isCurrent()) return;
      setMessage(t("Collection enregistrée dans votre compte."));
      setCollectionKind("smart");
      setFreezeAtCreation(false);
      setEditedCollection("");
      setName("");
      setExpression("");
      setEditingCollection(false);
      void refreshAfterWrite();
    } catch (failure) {
      if (isCurrent())
        setMessage(failure instanceof Error ? failure.message : t("Enregistrement impossible."));
    } finally {
      if (isCurrent()) setSaving(false);
    }
  }
  async function download(id: string) {
    const isCurrent = actions.capture(),
      source = library.source();
    if (!isCurrent()) return;
    setMessage("");
    try {
      const file = await requestAede<M3UFile>(
        `/api/me/v1/m3u/${encodeURIComponent(id)}`,
        {},
        "GET",
        undefined,
        source,
      );
      if (!isCurrent()) return;
      const path = await downloadM3U(file);
      if (isCurrent()) setMessage(t("M3U téléchargé : {0}", path));
    } catch (failure) {
      if (isCurrent())
        setMessage(failure instanceof Error ? failure.message : t("Téléchargement impossible."));
    }
  }
  let pageElement: HTMLElement | undefined;
  const changeLayout = createCardLayoutRetention(() => pageElement, ".collection-card");
  return (
    <section
      ref={(element) => {
        pageElement = element;
      }}
      class="page result-page personal-page"
      classList={{
        "history-page": props.section === "history",
        "collections-page": props.section === "collections",
      }}
    >
      <Show when={props.section === "collections"}>
        <StickyHeader visible={!!library.session() && !openedCollection()}>
          <CollectionManagerToolbar
            kind={collectionsKind()}
            reverse={collectionsReverse()}
            compact={collectionsCompact()}
            editing={editingCollection()}
            waiting={target.loading()}
            canCreate={library.session()?.account.role !== "auditor"}
            onKind={(kind) =>
              batch(() => {
                goToPage(0);
                setCollectionsKind(kind);
              })
            }
            onReverse={() => setCollectionsReverse(!collectionsReverse())}
            onCompact={() => {
              if (!collectionsCompact()) changeLayout(() => setCollectionsCompact(true));
            }}
            onGrid={() => {
              if (collectionsCompact()) changeLayout(() => setCollectionsCompact(false));
            }}
            onCreate={() => {
              if (saving()) return;
              const open = !editingCollection();
              setEditingCollection(open);
              if (open) queueMicrotask(() => nameInput?.focus());
            }}
          />
        </StickyHeader>
        <AccountNotice connected={!!library.session()} />
        <Show when={editingCollection()}>
          <form
            id="collection-editor"
            class="collection-form"
            method="post"
            aria-label={t("Créer une collection")}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label>
              {t("Nom de la collection")}{" "}
              <input
                ref={(element) => {
                  nameInput = element;
                }}
                required
                value={name()}
                onInput={(event) => setName(event.currentTarget.value)}
              />
            </label>
            <label>
              {t("Mode de la collection")}{" "}
              <ChoiceSelect
                value={collectionKind()}
                options={[
                  { value: "smart", label: t("Intelligente — suit une règle") },
                  { value: "manual", label: t("Manuelle — contenu choisi") },
                ]}
                onChange={setCollectionKind}
              />
            </label>
            <Show
              when={collectionKind() === "smart"}
              fallback={
                <p>{t("Créez une collection vide, puis ajoutez ses albums ou ses pistes.")}</p>
              }
            >
              <label>
                {t("Règle Aède")}{" "}
                <input
                  required
                  value={expression()}
                  placeholder="genre:Jazz"
                  onInput={(event) => setExpression(event.currentTarget.value)}
                />
              </label>{" "}
            </Show>
            <Show when={collectionKind() === "smart"}>
              <small>{t("La règle est validée et enregistrée par le moteur Aède.")}</small>
              <CollectionFreezeToggle
                checked={freezeAtCreation()}
                disabled={saving()}
                onChange={setFreezeAtCreation}
              />
            </Show>
            <div class="annotation-edit-actions">
              <button
                type="submit"
                class="primary"
                disabled={
                  !library.session() || library.session()?.account.role === "auditor" || saving()
                }
              >
                {t("Enregistrer la collection")}{" "}
              </button>
              <button
                type="button"
                class="quiet"
                disabled={saving()}
                onClick={() => setEditingCollection(false)}
              >
                {t("Annuler")}
              </button>
            </div>
          </form>
        </Show>
        <Show
          when={
            browsing() &&
            collections().some(
              (row) => !row.kind || !row.revision || row.release_refs === undefined,
            )
          }
        >
          <Feedback
            persistent
            message={t(
              "Le moteur Aède actif doit être mis à jour puis redémarré pour gérer le contenu et les règles des collections.",
            )}
          />
        </Show>
        <Show when={browsing()}>
          <Show when={collections().some((row) => typeof row.favourite !== "boolean")}>
            <p class="notice">
              {t(
                "Mettez à jour puis redémarrez Aède pour utiliser les favoris et À écouter plus tard sur les collections.",
              )}
            </p>
          </Show>
          <div
            class="collection-cards"
            classList={{ "collection-cards-list": collectionsCompact() }}
          >
            <For each={collections()}>
              {(row) => (
                <CollectionCardView
                  name={row.name}
                  reference={row.id ?? row.name}
                  covers={collectionCardCovers(row.release_refs)}
                  onOpen={() => {
                    setEditingCollection(false);
                    if (validCollectionId(row.id) && row.kind && row.revision)
                      props.onNavigate(collectionHref(row.id, library.source()));
                    else setLegacyCollection({ name: row.name });
                  }}
                  renderCover={(reference) => <CatalogueArtwork reference={reference} />}
                  coverActions={
                    <CollectionCoverActions
                      row={row}
                      onChanged={() => void refreshAfterWrite()}
                      onFeedback={(message, error) => setCoverFeedback({ message, error })}
                    />
                  }
                  title={
                    <RenameCollection
                      id={row.id}
                      name={row.name}
                      onEdit={
                        row.kind && row.revision
                          ? () => setEditedCollection(row.id ?? "")
                          : undefined
                      }
                      actions={
                        <>
                          <DeleteCollection
                            id={row.id}
                            name={row.name}
                            onDeleted={() => void refreshAfterWrite()}
                          />
                        </>
                      }
                      mode={
                        <CollectionMode
                          row={row}
                          editing={false}
                          onChanged={() => void refreshAfterWrite()}
                        />
                      }
                      onRenamed={() => void refreshAfterWrite()}
                    >
                      <span class="collection-duration" title={t("Durée totale")}>
                        {typeof row.album_count === "number" &&
                        Number.isSafeInteger(row.album_count) &&
                        row.album_count >= 0
                          ? `${row.album_count} ${t(row.album_count === 1 ? "album" : "albums")} · `
                          : ""}
                        {typeof row.track_count === "number" &&
                        Number.isSafeInteger(row.track_count) &&
                        row.track_count >= 0
                          ? `${row.track_count} ${t(row.track_count === 1 ? "piste" : "pistes")} · `
                          : ""}
                        {collectionDuration(row.duration_ms)}
                      </span>
                    </RenameCollection>
                  }
                ></CollectionCardView>
              )}
            </For>
          </div>
        </Show>
      </Show>
      <Show when={editedCollection()}>
        {(id) => (
          <CollectionEditor
            modal
            id={id()}
            onNavigate={props.onNavigate}
            onClose={(updated) => {
              setEditedCollection("");
              if (updated) void refreshAfterWrite();
            }}
          />
        )}
      </Show>
      <Feedback error persistent message={target.error()} />
      <Show when={props.section === "collections" && openedCollection()}>
        {(row) => (
          <CollectionAlbums
            name={row().name}
            id={target.current()?.id}
            compact={props.catalogCompact}
            onBack={() => {
              if (props.initialCollection) props.onNavigate("#/collections");
              else setLegacyCollection(undefined);
            }}
          />
        )}
      </Show>
      <Show when={props.section === "analysis" || props.section === "playlists"}>
        <label class="album-selection">
          {t("Album")}{" "}
          <ChoiceSelect
            label={t("Choisissez un album")}
            value={selected()}
            onChange={setSelected}
            options={[
              { value: "", label: t("Choisissez un album") },
              ...library.albums().map((album) => ({
                value: album.reference,
                label:
                  album.title +
                  " · " +
                  (library.artists().find((artist) => artist.reference === album.artist)?.name ??
                    t("Artistes divers")),
              })),
            ]}
          />
        </label>
        <Show when={album()}>
          {(value) => (
            <Show
              when={props.section === "analysis"}
              fallback={<M3UExport release={value().reference} title={value().title} />}
            >
              <JobControls release={value().reference} />
            </Show>
          )}
        </Show>
      </Show>
      <Show when={props.section === "playlists"}>
        <p class="muted">
          {t(
            "Listes déjà enregistrées sur Aède : téléchargez-les pour un autre lecteur. Les réenregistrements identiques sont regroupés.",
          )}
        </p>
        <ul class="personal-list">
          <For each={(page()?.items as Playlist[] | undefined)?.filter((row) => matches(row.name))}>
            {(row) => (
              <li>
                <strong>{row.name}</strong>
                <small>
                  {row.track_count} {t("pistes")}
                  <Show when={(row.duplicates ?? 1) > 1}>
                    {" "}
                    · {t("{0} enregistrements identiques", row.duplicates)}
                  </Show>
                </small>
                <button onClick={() => download(row.id)}>{t("Télécharger le M3U")}</button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.section === "history"}>
        <StickyHeader visible={!!library.session()}>
          <div class="personal-selection-actions history-selection-actions">
            <TrackPageSize
              value={historySize()}
              sizes={pageSizes}
              onChange={(size) =>
                batch(() => {
                  goToPage(0);
                  setHistorySize(size);
                })
              }
            />
            <Show when={(page()?.total ?? 0) > 0}>
              <div class="history-reset">
                <HistoryReset
                  onReset={() => {
                    if (offset() > 0) setOffset(0);
                    else void reads.refetchAfterHistoryReset();
                  }}
                />
              </div>
            </Show>
          </div>
        </StickyHeader>
        <Show when={videoListen()}>
          {(row) => (
            <HistoryNowPlaying
              item={row()}
              kind="video"
              paused={library.albumVideo.status() === "paused"}
              disabled={false}
              onResume={library.albumVideo.resume}
            />
          )}
        </Show>
        <Show when={externalListen()}>
          {(row) => (
            <HistoryNowPlaying
              item={{ title: row().title }}
              kind={row().kind}
              context={row().context}
              paused={row().paused}
              disabled={false}
              onResume={() => row().resume()}
            />
          )}
        </Show>
        <Show when={listening()}>
          {(row) => (
            <HistoryNowPlaying
              item={row()}
              paused={library.player.visualState().status === "paused"}
              disabled={library.player.busy() || !library.player.canStart(row().reference)}
              onResume={() => void library.player.action("resume")}
              lyric={cue()?.text.trim()}
            />
          )}
        </Show>
        <div
          class="history-results"
          ref={(element) => {
            historyResults = element;
          }}
        >
          <AccountNotice connected={!!library.session()} />
          <Show when={externalListen()?.kind === "podcast" && outdatedPodcastHistory()}>
            <p class="muted">
              {t("Mettez Aède à jour pour enregistrer les podcasts dans l’historique.")}
            </p>
          </Show>
          <Feedback message={replayError()} error />
          <ul class="personal-list">
            <For
              each={history().filter((row) => {
                const { title, artist, album, at } = historyDetails(row);
                return matches(
                  [
                    title,
                    artist,
                    album,
                    ...(row.radio?.broadcasts ?? row.podcast?.episodes ?? []),
                    new Date(at * 1000).toLocaleString(locale()),
                  ]
                    .filter(Boolean)
                    .join(" "),
                );
              })}
            >
              {(row) => (
                <Show
                  when={row.radio ?? row.podcast ?? row.video}
                  fallback={
                    <HistoryTrackRow
                      row={historyDetails(row)}
                      disabled={
                        historyTrackAction(row).disabled ||
                        library.player.busy() ||
                        !library.player.canStart(row.track)
                      }
                      onPlay={() =>
                        void library.player.startReference(
                          row.track,
                          historyTrackAction(row).positionMs,
                        )
                      }
                      actions={
                        <CoverPlay
                          reference={historyTrackAction(row).reference}
                          title={row.title}
                          disabled={historyTrackAction(row).disabled}
                          class="history-play"
                          onPlay={() =>
                            library.player.startReference(
                              row.track,
                              historyTrackAction(row).positionMs,
                            )
                          }
                          append
                        />
                      }
                    />
                  }
                >
                  {(visit) => {
                    if (row.video)
                      return (
                        <HistoryExternalRow
                          kind="video"
                          name={row.video.name}
                          artist={row.video.artist}
                          album={row.video.album}
                          items={[]}
                          at={row.at}
                          duration={row.ms_played ?? 0}
                        />
                      );
                    const key = () =>
                      row.radio ? "radio:" + row.radio.visit : "podcast:" + row.podcast!.feed;
                    const play = (episode?: string) => {
                      if (row.radio) replayRadio(row.radio);
                      else if (row.podcast && episode) void replayPodcast(row.podcast, episode);
                    };
                    return (
                      <HistoryExternalRow
                        kind={row.radio ? "radio" : "podcast"}
                        expanded={openExternalVisits.has(key())}
                        onExpanded={(open) => {
                          if (open) openExternalVisits.add(key());
                          else openExternalVisits.delete(key());
                        }}
                        name={visit().name}
                        disabled={
                          replayPending() ||
                          !hasWebServices() ||
                          (row.radio
                            ? !library.parental.radioAllowed() ||
                              !validStationUuid(row.radio.station)
                            : !library.parental.podcastsAllowed() ||
                              library.podcastListened.loading())
                        }
                        onPlay={() => play(row.podcast?.episodes[0])}
                        onEpisode={row.podcast ? play : undefined}
                        items={row.radio?.broadcasts ?? row.podcast!.episodes}
                        at={row.at}
                        duration={row.ms_played ?? 0}
                      />
                    );
                  }}
                </Show>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={!openedCollection() && (target.loading() || (reads.loading() && !reads.page()))}>
        <PageLoader />
      </Show>
      <Feedback error persistent message={browsing() ? (reads.page()?.error ?? "") : ""} />
      <Show
        when={
          browsing() &&
          ((!library.session() && ["collections", "history"].includes(props.section)) ||
            (page() &&
              !page()?.items.length &&
              (props.section !== "history" || !(listening() || externalListen() || videoListen()))))
        }
      >
        <EmptyState icon={sectionIcon(props.section)}>
          {t("Aucun élément enregistré dans cette rubrique.")}
        </EmptyState>
      </Show>
      <Show when={browsing() && ((page()?.total ?? 0) > pageSize() || offset() > 0)}>
        <Pagination
          offset={offset()}
          size={pageSize()}
          total={page()?.total ?? 0}
          count={page()?.items.length ?? 0}
          busy={reads.loading()}
          onOffset={goToPage}
        />
      </Show>
      <Feedback message={message()} />
      <Feedback message={coverFeedback().message} error={coverFeedback().error} />
    </section>
  );
}
