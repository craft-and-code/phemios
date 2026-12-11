import { createAudioChainObserver } from "./audio-chain-observer";
import { playbackState } from "../platform/desktop";
import { createTagEditor } from "../tag-editor/controller";
import { createDvdPlayback } from "../dvd/playback";
import { createMediaDsp, dspMedia } from "./media-dsp";
import { installMediaApplicationControls } from "./application-media-controls";
import { createApplicationControls } from "./application-controls";
import { installLibraryApplicationControls } from "./application-library-controls";
import { createSessionIdle } from "./session-idle";
import { createLocalPlayerControl } from "./local-player-control";
import { createListenBrainz } from "./listenbrainz";
import { createPreferredCovers } from "./preferred-covers";
import { sourceCapabilities } from "./album-visibility";
import type { FolderContent } from "../components/folder-browser/model";
import { createMtvSession } from "../mtv/session";
import { createTelevisionWindow } from "../presentation/television-window";
import { createPresentation } from "../presentation/controller";
import { presentationApi } from "../platform/desktop";
import {
  createAccountRadioFavourites,
  radioFavouriteOwner,
  radioListenLaterKey,
} from "../radio/account-favourites";
import { createMixedQueue } from "./mixed-queue";
import { albumVideoTitle } from "./album-video-model";
import { readAlbumVideos } from "./album-video";
import { createAlbumVideoPlayback } from "./album-video-playback";
import { nextArtworkPriority } from "./artwork-priority";
import { createGlobalSearchCache } from "./global-search";
/* @refresh reload */
// A replaced context must reload its consumers instead of mixing provider identities.
import { createAlarmPlayback } from "./alarm-playback";
import { createPlaybackSleepTimer } from "./sleep-playback";
import { createWindowPlacement } from "./window-placement";
import { createListenLater } from "./listen-later";
import { createExternalListening } from "../home/external-listening";
import { parentalPolicyStamp } from "./parental-controls";
import { activeNativeSessionConflict } from "./connection-recovery";
import { createNetworkAudio } from "../network-audio/controller";
import { prepareNetworkPlayback } from "../network-audio/local-handoff";
import { createPlaybackMeterPreference } from "./playback-meter-preference";
import { createDisplayAwake, anyAudioPlaying } from "./display-awake";
import { cdReference } from "../cd/model";
import { createAlbumLyrics } from "./album-lyrics";
import { createParentalAccess } from "./parental-access";
import { createParentalMedia } from "./parental-media";
import { createBackgroundPriority } from "./background-priority";
import { createRetainedSearch } from "./retained-search";
import { createLyricsTiming } from "./lyrics-timing";
import { createQueueLyrics } from "./queue-lyrics-controller";
import { createCatalogWatch } from "./catalog-watch";
import { createCatalogBootstrap } from "./catalog-bootstrap";
import { annotateAlbum } from "./album-annotation";
import { annotateArtist } from "./artist-annotation";
import { createAnnotationLoader, parseAnnotation } from "./annotation-loading";
import { createSavedSettings } from "./saved-settings";
import { createTagPreferences } from "./tag-preferences";
import { createMissingCoverLoader } from "./missing-artwork";
import { missingCoverAede } from "../platform/desktop";
import { createMissingCatalog } from "./missing";
import { t } from "../i18n";
import { catalogOrigins, effectiveSource, referenceSource, type SourceId } from "./sources";
import {
  startLocal,
  loginLocalAccount,
  initializeLocalAccount as initializeLocalAccountNative,
  stopLocal,
  localStatus,
  setRequestSource,
  recordDiagnostic,
} from "../platform/desktop";
import {
  createContext,
  batch,
  untrack,
  createEffect,
  useContext,
  createSignal,
  createMemo,
  onMount,
  onCleanup,
  on,
  type ParentProps,
  type Accessor,
} from "solid-js";
import { createAccountPodcasts } from "../podcasts/account-store";
import { createPodcastDirectory } from "../podcasts/directory";
import { browserPodcastMedia, createPodcastPlayback } from "../podcasts/playback";
import { browserRadioMedia, createRadioPlayback } from "../radio/playback";
import { radioSongQuery } from "../radio/song-art";
import { createRadioNowPlaying } from "../radio/now-playing";
import { readRadioNowPlaying, resolveRadio, browsePodcastDirectory } from "../platform/desktop";
import { createPlayback } from "./playback";
import { connectionMonitor } from "./connection";
import { createLibraryScan } from "./library-scan";
import { createJobs } from "./jobs";
import { requestAede } from "../platform/desktop";
import { createStore } from "solid-js/store";
import { demoAlbums, demoArtists } from "../demo/catalog";
import {
  artworkAede,
  originalArtworkAede,
  manageImageCache,
  cachedAede,
  clearServerCache as clearServerCacheNative,
  isNative,
  loginAede,
  restoreAedeSession,
  logoutAede,
  syncAede,
} from "../platform/desktop";
import { parseSnapshot, type AccountSession, type Snapshot, type Annotation } from "./server";
import type { Artist, Album } from "./types";
interface Library {
  audioChain: ReturnType<typeof createAudioChainObserver>;
  dvd: ReturnType<typeof createDvdPlayback>;
  mtv: ReturnType<typeof createMtvSession>;
  mediaDsp: ReturnType<typeof createMediaDsp>;
  streamingSuspended: () => boolean;
  prepareStreaming: (current: () => boolean) => Promise<void>;
  listenBrainz: ReturnType<typeof createListenBrainz>;
  radioListenLater: ReturnType<typeof createAccountRadioFavourites>;
  albumVideo: ReturnType<typeof createAlbumVideoPlayback>;
  externalListening: ReturnType<typeof createExternalListening>;
  sleepTimer: ReturnType<typeof createPlaybackSleepTimer>;
  alarms: ReturnType<typeof createAlarmPlayback>;
  displayAwake: ReturnType<typeof createDisplayAwake>;
  playbackMeter: ReturnType<typeof createPlaybackMeterPreference>;
  parental: ReturnType<typeof createParentalAccess>;
  queueLyrics: ReturnType<typeof createQueueLyrics>;
  lyricsTiming: ReturnType<typeof createLyricsTiming>;
  albumLyrics: ReturnType<typeof createAlbumLyrics>;
  savedSettings: ReturnType<typeof createSavedSettings>;
  idleSession: ReturnType<typeof createSessionIdle>;
  applicationControls: ReturnType<typeof createApplicationControls>;
  tagEditor: ReturnType<typeof createTagEditor>;
  /** Snapshot the active account reservation for external-command admission. */
  accountChanging: () => boolean;
  missing: ReturnType<typeof createMissingCatalog>;
  missingArtwork: {
    image: (row: import("./missing").MissingAlbum) => string | undefined;
    error: (row: import("./missing").MissingAlbum) => string | undefined;
    load: (row: import("./missing").MissingAlbum, retry?: boolean) => Promise<void>;
    cancel: (rows: readonly import("./missing").MissingAlbum[]) => void;
    status: (
      row: import("./missing").MissingAlbum,
    ) => ReturnType<ReturnType<typeof createMissingCoverLoader>["status"]>;
  };
  presentation: ReturnType<typeof createPresentation>;
  television: ReturnType<typeof createTelevisionWindow>;
  networkAudio: ReturnType<typeof createNetworkAudio>;
  player: ReturnType<typeof createMixedQueue>;
  /** Durable native history notice from the selected authority, including a confirmed Stop. */
  listeningCheckpoint: (source: SourceId) => string | undefined;
  radio: ReturnType<typeof createRadioPlayback>;
  radioTrack: ReturnType<typeof createRadioNowPlaying>;
  podcast: ReturnType<typeof createPodcastPlayback>;
  podcastListened: ReturnType<typeof createAccountPodcasts>;
  podcastDirectory: ReturnType<typeof createPodcastDirectory>;
  podcastSubscriptions: ReturnType<typeof createAccountPodcasts>;
  tasks: ReturnType<typeof createJobs>;
  scans: ReturnType<typeof createLibraryScan>;
  artists: Accessor<readonly Artist[]>;
  albums: Accessor<readonly Album[]>;
  rememberCatalogue: <K extends "albums" | "artists">(
    source: SourceId,
    snapshot: Snapshot,
    kind: K,
    rows: readonly Snapshot[K][number][],
    warmArtwork?: boolean,
  ) => void;
  demo: boolean;
  session: Accessor<AccountSession | undefined>;
  serverSession: Accessor<AccountSession | undefined>;
  /** Startup restores saved connections and their initial catalogue before showing disconnected views. */
  restoringSessions: Accessor<boolean>;
  localSession: Accessor<AccountSession | undefined>;
  source: Accessor<SourceId>;
  origins: Accessor<readonly SourceId[]>;
  advancedSearch: ReturnType<typeof createRetainedSearch>;
  globalSearch: ReturnType<typeof createGlobalSearchCache<import("./global-search").GlobalReply>>;
  globalRadioSearch: ReturnType<
    typeof createGlobalSearchCache<ReturnType<typeof import("../radio/directory").parseStations>>
  >;
  globalPodcastSearch: ReturnType<
    typeof createGlobalSearchCache<import("../podcasts/directory").PodcastDirectory>
  >;
  trackSources: Accessor<readonly import("./combined-tracks").TrackSource[]>;
  chooseSource: (source: SourceId) => void;
  sessionFor: (reference: string) => AccountSession | undefined;
  enableLocal: () => Promise<void>;
  disableLocal: () => Promise<void>;
  initializeLocalAccount: (username: string, password: string) => Promise<void>;
  switchAccount: (
    source: SourceId,
    server: string,
    username: string,
    password: string,
  ) => Promise<void>;
  busy: Accessor<boolean>;
  connected: Accessor<boolean>;
  error: Accessor<string>;
  snapshot: Accessor<Snapshot | undefined>;
  /** Public projection remains readable after logout, without private annotations. */
  publicSnapshot: (source: SourceId) => Snapshot | undefined;
  serverCache: Accessor<Snapshot | undefined>;
  serverCacheHidden: Accessor<boolean>;
  setServerCacheHidden: (hidden: boolean) => void;
  clearServerCache: () => Promise<void>;
  connect: (
    server: string,
    username: string,
    password: string,
    certificate?: number[],
  ) => Promise<void>;
  sync: (source?: SourceId, signal?: AbortSignal) => Promise<void>;
  /** Last confirmed catalogue publication for the current login, in milliseconds. */
  lastSynchronizedAt: (source: SourceId) => number | undefined;
  disconnect: () => Promise<void>;
  refreshPreferredCovers: (source: SourceId) => Promise<unknown> | void | null;
  image: (reference: string, kind: string) => string | undefined;
  originalImage: (reference: string, kind: string, signal: AbortSignal) => Promise<FolderContent>;
  imageError: (reference: string, kind: string) => string | undefined;
  warmImage: (reference: string, kind: string) => Promise<void>;
  refreshArtistImages: (
    reference: string,
  ) => Promise<import("../platform/desktop").ImageCacheUsage>;
  prioritizeImage: (reference: string, kind: string) => void;
  /** Promote images for visible cards, with nearby cards queued behind them. */
  prioritizeVisibleArtwork: (
    reference: string,
    kinds: readonly string[],
    nearby?: boolean,
  ) => () => void;
  /** Visible Home reads lead the shared worker, including references outside the current page. */
  prioritizeHomeArtwork: (reference: string, kind: string) => () => void;
  /** Give the initial Home data a bounded window to publish before background images begin. */
  waitForHomeArtwork: () => () => void;
  mediaProgress: Accessor<readonly [number, number]>;
  mediaErrors: Accessor<number>;
  updateAnnotation: (reference: string, value: Annotation | null) => void;
  annotations: Record<string, Annotation | undefined>;
  annotationStatus: ReturnType<typeof createAnnotationLoader>["status"];
  refreshAnnotations: ReturnType<typeof createAnnotationLoader>["load"];
  tagPreferences: ReturnType<typeof createTagPreferences>;
  listenLater?: ReturnType<typeof createListenLater>;
}
const Context = createContext<Library>();
/** Public catalog is cached; own annotations and session secrets remain separate. */
export function LibraryProvider(props: ParentProps) {
  const demo = !isNative();
  const [serverSnapshot, setServerSnapshot] = createSignal<Snapshot>(),
    [localSnapshot, setLocalSnapshot] = createSignal<Snapshot>(),
    [serverSession, setSession] = createSignal<AccountSession>(),
    [localSession, setLocalSession] = createSignal<AccountSession>(),
    [restoringSessions, setRestoringSessions] = createSignal(!demo),
    [selectedSource, setSource] = createSignal<SourceId>("server"),
    [busy, setBusy] = createSignal(false),
    [connected, setConnected] = createSignal(false),
    [error, setError] = createSignal("");
  const [serverCacheHidden, setCacheHidden] = createSignal(false);
  const visibilityKey = "phemios.server-cache-hidden.v1";
  try {
    const saved = localStorage.getItem(visibilityKey);
    if (saved !== null && saved !== "true" && saved !== "false") throw new Error();
    setCacheHidden(saved === "true");
  } catch {
    setError(t("Réglage du cache serveur inaccessible."));
  }
  function setServerCacheHidden(hidden: boolean) {
    if (serverSession() || busy())
      throw new Error(t("Déconnectez le serveur avant de modifier son cache."));
    localStorage.setItem(visibilityKey, String(hidden));
    setCacheHidden(hidden);
    advancedSearch.reset();
  }
  async function clearServerCache() {
    if (serverSession() || busy() || disconnectingServer)
      throw new Error(t("Déconnectez le serveur avant de vider son cache."));
    const current = bootstrap.capture("server");
    setBusy(true);
    try {
      await clearServerCacheNative(current);
      if (current()) {
        setServerSnapshot(undefined);
        advancedSearch.reset();
        clearMedia("server");
        if (admittedSnapshot("local")) void warmCovers();
      }
    } finally {
      if (bootstrap.active()) setBusy(false);
    }
  }
  const sessionAt = (owner: SourceId) => (owner === "local" ? localSession() : serverSession());
  const rawSnapshot = (owner: SourceId) => (owner === "local" ? localSnapshot() : serverSnapshot());
  const parentalSync = new Set<SourceId>();
  const policyEpochs: Record<SourceId, number> = { local: 0, server: 0 };
  const parentalEpochs = {
    local: createSignal(0),
    server: createSignal(0),
  };
  const parental = createParentalAccess({
    session: sessionAt,
    source: () => source(),
    changed: (owner) => {
      stopControlledSource(owner);
      parentalSync.add(owner);
      clearMedia(owner);
      if (snapshot()) void warmCovers();
      parentalEpochs[owner][1]((epoch) => epoch + 1);
    },
    unavailable: stopControlledSource,
  });
  const admitted = {
    local: createMemo(() => {
      const value = rawSnapshot("local");
      return parental.catalogVisible("local", value) ? value : undefined;
    }),
    server: createMemo(() => {
      const value = rawSnapshot("server"),
        account = serverSession();
      // Public data can survive logout, but never represent another connected authority.
      return (account || !serverCacheHidden()) &&
        (!account || value?.server === account.server) &&
        parental.catalogVisible("server", value)
        ? value
        : undefined;
    }),
  };
  const admittedSnapshot = (owner: SourceId) => admitted[owner]();
  function stopControlledSource(owner: SourceId) {
    policyEpochs[owner]++;
    annotationsLoader.reset(owner);
    advancedSearch.reset();
    if (radioGuard?.applies(owner)) {
      radioGuard.stop();
      radio.stop();
    }
    if (podcastGuard?.applies(owner)) {
      podcastGuard.stop();
      podcast.stop();
    }
    if (player?.ownsSource(owner)) {
      void player.revoke();
    }
  }
  const origins = createMemo(() =>
    catalogOrigins(
      [
        ...(admittedSnapshot("local")?.artists ?? []),
        ...(admittedSnapshot("local")?.albums ?? []),
        ...(admittedSnapshot("server")?.artists ?? []),
        ...(admittedSnapshot("server")?.albums ?? []),
      ].map((row) => row.reference),
    ),
  );
  const trackSources = createMemo(() =>
    (["local", "server"] as const).flatMap((owner) => {
      const session = owner === "local" ? localSession() : serverSession();
      const snapshot = admittedSnapshot(owner);
      return session
        ? [
            {
              source: owner,
              identity: `${session.server}:${session.account.id}`,
              ...(snapshot ? { scannedAt: snapshot.scannedAt } : {}),
            },
          ]
        : [];
    }),
  );
  const advancedSearch = createRetainedSearch(parental.viewScope, () =>
    JSON.stringify(
      trackSources().map((row) => [
        row.source,
        row.scannedAt,
        admittedSnapshot(row.source)?.catalogueOnDemand?.revision,
      ]),
    ),
  );
  const globalSearch = createGlobalSearchCache(advancedSearch.scope);
  if (typeof window !== "undefined") {
    window.addEventListener("phemios-collections-changed", globalSearch.invalidate);
    onCleanup(() =>
      window.removeEventListener("phemios-collections-changed", globalSearch.invalidate),
    );
  }
  const globalRadioSearch = createGlobalSearchCache<
    ReturnType<typeof import("../radio/directory").parseStations>
  >(advancedSearch.scope);
  const globalPodcastSearch = createGlobalSearchCache<
    import("../podcasts/directory").PodcastDirectory
  >(advancedSearch.scope);
  const tagPreferences = createTagPreferences();
  const source = createMemo(() =>
    effectiveSource(
      selectedSource(),
      trackSources().map((row) => row.source),
      origins(),
    ),
  );
  createEffect(() => setRequestSource(source()));
  const session = () => (source() === "local" ? localSession() : serverSession());
  const sessionFor = (reference: string) =>
    cdReference(reference)
      ? undefined
      : referenceSource(reference) === "local"
        ? localSession()
        : serverSession();
  const snapshot = createMemo<Snapshot | undefined>(() => {
    const remote = admittedSnapshot("server"),
      local = admittedSnapshot("local");
    const base = remote ?? local;
    return base
      ? {
          ...base,
          artists: [...(local?.artists ?? []), ...(remote?.artists ?? [])],
          albums: [...(local?.albums ?? []), ...(remote?.albums ?? [])],
          ...(local?.tracks || remote?.tracks
            ? { tracks: [...(local?.tracks ?? []), ...(remote?.tracks ?? [])] }
            : {}),
          ...(local?.labels || remote?.labels
            ? { labels: [...(local?.labels ?? []), ...(remote?.labels ?? [])] }
            : {}),
        }
      : undefined;
  });
  function chooseSource(value: SourceId) {
    setRequestSource(value);
    setSource(value);
  }
  const [images, setImages] = createStore<Record<string, string | undefined>>({}),
    [imageErrors, setImageErrors] = createStore<Record<string, string | undefined>>({}),
    [annotations, setAnnotations] = createStore<Record<string, Annotation | undefined>>({});
  const [mediaProgress, setMediaProgress] = createSignal<readonly [number, number]>([0, 0]);
  const bootstrap = createCatalogBootstrap({
    session: (owner) => (owner === "local" ? localSession() : serverSession()),
    read: cachedAede,
    publish: (owner, cached) => {
      const value = parseSnapshot(cached);
      if (owner === "local") setLocalSnapshot(value);
      else setServerSnapshot(value);
    },
    failed: (failure) =>
      setError(failure instanceof Error ? failure.message : t("Cache inaccessible.")),
  });
  onCleanup(bootstrap.dispose);
  const connection = connectionMonitor(async () => {
    const current = serverSession();
    if (!current) throw new Error(t("Session absente."));
    const account = await requestAede<{ id: string; enabled: boolean }>(
      "/api/auth/v1/session",
      {},
      "GET",
      null,
      "server",
    );
    if (account.id !== current.account.id || !account.enabled)
      throw new Error(t("Session invalide."));
  }, setConnected);
  const radioListenLater = createAccountRadioFavourites(
    () => radioFavouriteOwner(source(), session()),
    (owner, method, body) =>
      requestAede("/api/me/v1/preferences", {}, method, body ?? null, owner.source, owner.session),
    radioListenLaterKey,
  );
  const savedSettings = createSavedSettings(session, source);
  const windowPlacement = createWindowPlacement({
    ready: savedSettings.ready,
    writable: () => session()?.account.role !== "auditor",
    flush: savedSettings.flush,
    failure: setError,
  });
  const cdAllowed = () =>
    (["local", "server"] as const).every((owner) => {
      const account = sessionAt(owner);
      return (
        !account ||
        (["user", "admin"].includes(account.account.role) &&
          parental.available(owner) &&
          !parental.status(owner)?.policy.enabled)
      );
    });
  let mixed: ReturnType<typeof createMixedQueue> | undefined;
  const [streamingSuspended, setStreamingSuspended] = createSignal(false);
  let streamingIntent = 0;
  const [diagnosticRoute, setDiagnosticRoute] = createSignal<"local" | "media" | "network">(
    "local",
  );
  /** Every audible entry point retires competing decoders before opening its output. */
  async function preparePlaybackSource(
    target: "native" | "dvd" | "radio" | "podcast" | "video" | "mtv" | "streaming" | "network",
    current: () => boolean,
  ) {
    if (!current()) return;
    if (target === "streaming") setStreamingSuspended(false);
    else streamingIntent++;
    if (target !== "dvd") await dvd.pauseForHandoff();
    if (!current()) return;
    if (target !== "mtv") await mtv.pauseForHandoff(current);
    if (!current()) return;
    if (target !== "radio") radio.stop();
    if (target !== "podcast") {
      if (["dvd", "mtv", "streaming", "video"].includes(target)) podcast.pause();
      else podcast.stop();
    }
    if (target !== "video") {
      if (target === "dvd" || target === "mtv" || target === "streaming") albumVideo.pause();
      else albumVideo.stop();
    }
    if (target !== "network") {
      const submitted = networkAudio.pendingStart();
      if (submitted) {
        await submitted;
        if (!current()) return;
        if (networkAudio.error() && !networkAudio.run()) throw Error(networkAudio.error());
      }
      if (networkAudio.busy() && !networkAudio.active()) networkAudio.cancelRead();
      // A failed control session does not prove that its receiver stopped playing.
      if (
        networkAudio.active() ||
        ["stop_unconfirmed", "failed"].includes(networkAudio.run()?.status ?? "")
      ) {
        await networkAudio.stop();
        if (!current()) return;
        const remaining = networkAudio.run();
        if (
          networkAudio.active() ||
          (remaining && !["stopped", "completed"].includes(remaining.status))
        )
          throw Error(t("Arrêtez la diffusion réseau avant une nouvelle lecture."));
      }
    }
    if (target !== "native") await nativePlayer.pauseForHandoff(current);
    if (!current()) return;
    await mediaDsp.park();
    if (current()) {
      setDiagnosticRoute(
        target === "native" ? "local" : target === "network" ? "network" : "media",
      );
      if (target !== "streaming") setStreamingSuspended(true);
    }
  }
  const nativePlayer = createPlayback(
    () =>
      [localSession(), serverSession()].some(
        (value) => value && ["user", "admin"].includes(value.account.role),
      ),
    () => ({ albums: albums(), artists: artists() }),
    () => {
      albumVideo.stop();
      mixed?.beforeMusicStart();
      radio.stop();
      podcast.stop();
    },
    sessionFor,
    (reference) => referenceSource(reference) === "local" || connected(),
    {
      native: isNative,
      beforeOutput: (current) => preparePlaybackSource("native", current),
      beforeClose: async () => {
        await dvd.stop();
        mtv.pause();
        albumVideo.pause();
        const listening = externalListening.suspend();
        try {
          podcast.pause();
          await podcast.flush();
          mixed?.flushMixedQueue();
          await windowPlacement.save();
        } finally {
          await listening;
        }
      },
      deferAppend: (rows) => mixed?.deferAppend(rows),
      deferSelection: async (rows, index, fadeIn) => {
        if (!mixed) throw Error(t("Lecture indisponible."));
        await mixed.startMixedSelection(rows, index, fadeIn);
      },
      repeatOverride: () => mixed?.repeatOverride(),
      allowed: cdAllowed,
      resumeScope: (source) =>
        parental.available(source)
          ? parentalPolicyStamp(parental.status(source)?.policy)
          : undefined,
    },
  );
  const player = createMixedQueue(nativePlayer, {
    radio: () => radio,
    video: () => albumVideo,
    source,
    session: sessionFor,
    scope: (origin) =>
      parental.available(origin) ? parentalPolicyStamp(parental.status(origin)?.policy) : undefined,
  });
  mixed = player;
  const dvdIdentity = createMemo(() => ({
    local: localSession(),
    server: serverSession(),
    source: source(),
  }));
  const dvd = createDvdPlayback({
    owner: session,
    source,
    identity: dvdIdentity,
    allowed: cdAllowed,
    prepare: async (current) => {
      await preparePlaybackSource("dvd", current);
    },
    device: nativePlayer.device,
    policy: nativePlayer.policy,
    profile: nativePlayer.readProfile,
    volume: nativePlayer.settledVolume,
    rememberVolume: nativePlayer.rememberVolume,
    unmutedVolume: nativePlayer.unmutedVolume,
    revision: () => ({
      dsp: nativePlayer.dsp(),
      revision: nativePlayer.profileRevision(),
      policy: nativePlayer.policy(),
    }),
  });
  createEffect(() => {
    if (!cdAllowed() && player.isCd()) void player.revoke();
  });
  const externalListening = createExternalListening({
    capture: (kind) => {
      const origin = (kind === "radio" ? radioGuard.source() : undefined) ?? source(),
        owner = sessionAt(origin);
      return owner ? { source: origin, owner } : undefined;
    },
    session: sessionAt,
    report: (message) => setError(t("Statistiques") + " : " + message),
  });
  const mediaDsp = createMediaDsp({
    owner: session,
    source,
    device: nativePlayer.device,
    policy: nativePlayer.policy,
    volume: nativePlayer.settledVolume,
    profile: nativePlayer.readProfile,
    revision: () => ({ dsp: nativePlayer.dsp(), profile: nativePlayer.profileRevision() }),
    error: setError,
    pause: async () => {
      radio.pause();
      podcast.pause();
      albumVideo.pause();
      await mtv.pauseForHandoff();
    },
  });
  const radioGuard = createParentalMedia({
    access: parental,
    source,
    session: sessionAt,
    stop: () => radio.stop(),
    error: setError,
  });
  const podcastGuard = createParentalMedia({
    access: parental,
    source,
    session: sessionAt,
    stop: () => podcast.stop(),
    error: setError,
  });
  const radio = createRadioPlayback(
    resolveRadio,
    async (current) => {
      await preparePlaybackSource("radio", current);
      if (!current()) return;
      nativePlayer.dismissAlbumVideos();
      const selected = radio.station();
      if (selected) externalListening.beginRadio(selected);
      await mediaDsp.prepare(current);
    },
    dspMedia(() => browserRadioMedia({ dsp: mediaDsp }), mediaDsp),
    player.settledVolume,
    {
      capture: (origin) => {
        if (origin === undefined) mixed?.beforeRadioStart();
        return radioGuard.capture(origin);
      },
    },
    player.rememberVolume,
    player.unmutedVolume,
  );
  const radioTrack = createRadioNowPlaying(
    () =>
      isNative() && radio.status() === "playing" && radio.station()
        ? radio.station()!.uuid + ":" + radio.revision()
        : undefined,
    (visit) => readRadioNowPlaying(visit.split(":")[0]!),
  );
  createEffect(() => {
    const song = radioSongQuery(radioTrack());
    if (song && radio.station())
      externalListening.broadcast(radio.station()!.uuid, song.artist + " — " + song.title);
  });
  const podcastListened = createAccountPodcasts(session, source);
  const podcastDirectoryOwner = createMemo(() => ({
    session: session(),
    source: source(),
    policy: parental.viewScope(),
  }));
  const podcastDirectory = createPodcastDirectory(podcastDirectoryOwner, browsePodcastDirectory);
  const podcast = createPodcastPlayback(
    async (current) => {
      await preparePlaybackSource("podcast", current);
      if (!current()) return;
      nativePlayer.dismissAlbumVideos();
      mixed?.suspendMixedQueue();
      const feed = podcast.podcast(),
        selected = podcast.episode();
      if (feed && selected) externalListening.beginPodcast(feed, selected);
      await mediaDsp.prepare(current);
    },
    dspMedia(() => browserPodcastMedia({ dsp: mediaDsp }), mediaDsp),
    (feed, id) => {
      void podcastListened.mark(feed, id);
    },
    player.settledVolume,
    () => podcastListened.capture().current,
    podcastGuard.authorize,
    player.rememberVolume,
    player.unmutedVolume,
    podcastListened.capture,
  );
  const albumVideo = createAlbumVideoPlayback({
    beforeResume: async (current) => {
      await preparePlaybackSource("video", current);
      await mediaDsp.prepare(current);
    },
    audio: mediaDsp,
    session: sessionFor,
    policy: parental.viewScope,
    prepare: async (current) => {
      await preparePlaybackSource("video", current);
      await mediaDsp.prepare(current);
      return nativePlayer.settledVolume();
    },
    unmutedVolume: nativePlayer.unmutedVolume,
    rememberVolume: nativePlayer.rememberVolume,
    observe: ({ album, owner, video }, status) =>
      externalListening.observeVideo(
        { source: referenceSource(album.reference), owner },
        album.reference,
        {
          id: video.id,
          title: albumVideoTitle(video),
          album: album.title,
          artist: album.artistName || artists().find((row) => row.reference === album.artist)?.name,
        },
        status,
      ),
  });
  createEffect(
    on(
      () => [nativePlayer.albumVideoPlan(), parental.viewScope()] as const,
      ([plan]) => {
        const album = plan?.rows[0]?.album;
        if (!plan || !album || !parental.available(referenceSource(plan.reference))) return;
        let retired = false;
        onCleanup(() => {
          retired = true;
        });
        const current = () =>
          !retired &&
          nativePlayer.albumVideoPlan() === plan &&
          sessionFor(plan.reference) === plan.owner;
        void readAlbumVideos(plan.reference, plan.owner)
          .then(async (list) => {
            if (!current() || !list?.items.length) return;
            const ended = nativePlayer.albumVideoContinuation() === plan;
            if (nativePlayer.state().status === "ended" && !ended) return;
            await player.appendAlbumVideos(album, list, plan.queueId, ended);
          })
          .catch((failure) => {
            if (current()) setError(failure instanceof Error ? failure.message : String(failure));
          });
      },
    ),
  );
  createEffect(() => radioGuard.observe(radio.status()));
  createEffect(() => podcastGuard.observe(podcast.status()));
  createEffect(() => externalListening.observe("radio", radio.status()));
  createEffect(() => externalListening.observe("podcast", podcast.status()));
  createEffect(() => {
    serverSession();
    localSession();
    externalListening.retire();
  });
  onMount(() => {
    const suspend = () => externalListening.suspend(),
      resume = () => externalListening.resume();
    window.addEventListener("pagehide", suspend);
    window.addEventListener("beforeunload", suspend);
    window.addEventListener("pageshow", resume);
    document.addEventListener("freeze", suspend);
    document.addEventListener("resume", resume);
    onCleanup(() => {
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("beforeunload", suspend);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("freeze", suspend);
      document.removeEventListener("resume", resume);
    });
  });

  createEffect(on([session, source], () => podcast.stop(), { defer: true }));

  createEffect(() => {
    const account = session();
    if (account) player.identify(`${source()}:${account.server}:${account.account.id}`);
  });
  const tasks = createJobs(() => !!localSession() || !!serverSession(), {
    session: (source) => (source === "local" ? localSession() : serverSession()),
    changed: async (source) => {
      await sync(source);
    },
  });
  const scans = createLibraryScan({ session: sessionAt, tasks });
  createBackgroundPriority({
    jobs: tasks.jobs,
    sessions: { local: localSession, server: serverSession },
    playing: () =>
      ["playing", "connecting"].includes(player.state().status) ||
      ["playing", "connecting"].includes(radio.status()) ||
      ["playing", "connecting"].includes(podcast.status()) ||
      albumVideo.status() === "playing",
  });
  const sleepIdentity = createMemo(() => ({
    local: localSession(),
    server: serverSession(),
    source: source(),
  }));
  const sleepTimer = createPlaybackSleepTimer({ identity: sleepIdentity, player, radio, podcast });
  const alarms = createAlarmPlayback({
    sessionFor: sessionAt,
    chooseSource: setSource,
    session,
    source,
    albums: () => albums(),
    player,
    cancelSleep: sleepTimer.cancel,
    scannedAt: () => trackSources().find((row) => row.source === source())?.scannedAt,
  });
  const displayAwake = createDisplayAwake({
    native: isNative(),
    playing: () =>
      anyAudioPlaying(
        player.state().status,
        radio.status(),
        podcast.status(),
        albumVideo.status(),
      ) || dvd.playing(),
  });
  const television = createTelevisionWindow();
  const presentation = createPresentation(presentationApi, () => session(), television);
  const networkAudio = createNetworkAudio({
    report: recordDiagnostic,
    source,
    session: sessionAt,
    queue: player.queue,
    policy: nativePlayer.policy,
    profile: async () => JSON.parse(await nativePlayer.readProfile()),
    beforeStart: async (current) => {
      await preparePlaybackSource("network", current);
      if (!current()) return;
      await prepareNetworkPlayback(
        player,
        t("Arrêtez la lecture locale avant la diffusion réseau."),
      );
    },
  });
  const mtvIdentity = createMemo(() => ({
    owner: session(),
    source: source(),
    policy: parental.viewScope(),
  }));
  const mtv = createMtvSession({
    identity: mtvIdentity,
    allowed: () =>
      !!session() &&
      parental.available() &&
      !session()?.account.parental_enabled &&
      !parental.status()?.policy.enabled,
    prepare: async (current) => {
      await preparePlaybackSource("mtv", current);
      await mediaDsp.prepare(current, "embedded");
      if (current()) mtv.setVolume(await nativePlayer.settledVolume());
    },
    volume: (value) => {
      mediaDsp.volume(value);
      nativePlayer.rememberVolume(value);
    },
    playing: () =>
      ["playing", "connecting"].includes(player.state().status) ||
      ["playing", "connecting"].includes(radio.status()) ||
      ["playing", "connecting"].includes(podcast.status()) ||
      albumVideo.status() === "playing" ||
      networkAudio.active(),
  });
  const lyricsTiming = createLyricsTiming();
  const queueLyrics = createQueueLyrics({
    timing: lyricsTiming,
    queue: () => player.queue().filter((row) => row.reference.startsWith("track:")),
    sessionFor,
    tasks,
  });
  const albumLyrics = createAlbumLyrics({ sessionFor, tasks, timing: lyricsTiming });
  const pending = new Map<string, Promise<void>>(),
    resident = new Map<string, HTMLImageElement>();
  let generation = 0;
  const decodeBudget = 16 * 1024 * 1024; // Pixels, roughly 64 MiB RGBA.
  let decodedPixels = 0;
  const pixels = (image: HTMLImageElement) => image.naturalWidth * image.naturalHeight || 0;
  function forgetDecoded(id: string) {
    const image = resident.get(id);
    if (!image) return;
    decodedPixels -= pixels(image);
    resident.delete(id);
  }
  const [demandRows, setDemandRows] = createSignal<
    Partial<
      Record<
        SourceId,
        {
          snapshot: Snapshot;
          artists: readonly Artist[];
          albums: readonly Album[];
        }
      >
    >
  >({});
  function rememberCatalogue<K extends "artists" | "albums">(
    owner: SourceId,
    snapshot: Snapshot,
    kind: K,
    rows: readonly Snapshot[K][number][],
    warmArtwork = true,
  ) {
    if (admittedSnapshot(owner) !== snapshot || !rows.length) return;
    let changed = false;
    setDemandRows((all) => {
      const held = all[owner];
      const previous = held?.snapshot === snapshot ? held : { artists: [], albums: [] };
      const retained = new Set<Artist | Album>(previous[kind]);
      if (rows.every((row) => retained.has(row))) return all;
      changed = true;
      const fresh = new Set(rows.map((row) => row.reference));
      return {
        ...all,
        [owner]: {
          ...previous,
          snapshot,
          [kind]: [...previous[kind].filter((row) => !fresh.has(row.reference)), ...rows].slice(
            -300,
          ),
        },
      };
    });
    if (changed && warmArtwork) void warmCovers();
  }
  const retainedDemand = <K extends "artists" | "albums">(kind: K) =>
    (["local", "server"] as const).flatMap((owner): readonly Snapshot[K][number][] => {
      const held = demandRows()[owner];
      return held && held.snapshot === admittedSnapshot(owner) ? held[kind] : [];
    });
  const artists = createMemo(() =>
    [...(snapshot()?.artists ?? (demo ? demoArtists : [])), ...retainedDemand("artists")].map(
      (artist) => annotateArtist(artist, annotations[artist.reference]),
    ),
  );
  const albums = createMemo(() =>
    [...(snapshot()?.albums ?? (demo ? demoAlbums : [])), ...retainedDemand("albums")].map(
      (album) => annotateAlbum(album, annotations[album.reference]),
    ),
  );
  const preferredCovers = createPreferredCovers(
    (source) => {
      const owner = sessionAt(source),
        snapshot = admittedSnapshot(source);
      if (!owner || !snapshot || demo) return false;
      return {
        owner,
        revision: String(snapshot.catalogueOnDemand?.revision ?? snapshot.scannedAt),
        stamp: Object.values(annotations)
          .filter((row) => row?.preferred_edition && referenceSource(row.reference) === source)
          .map((row) => row!.reference)
          .sort()
          .join("\n"),
        policy: parental.viewScope(),
      };
    },
    async (source, owner) =>
      (await sourceCapabilities(source, owner)).includes("preferred_edition_covers_v1")
        ? requestAede("/api/me/v1/preferred-edition-covers", {}, "GET", null, source, owner)
        : { items: [] },
  );
  const exactKey = (ref: string, kind: string) => `${kind}:${ref}`;
  const key = (ref: string, kind: string) => exactKey(preferredCovers.reference(ref, kind), kind);
  const resolvedKey = (id: string) => {
    const split = id.indexOf(":");
    return key(id.slice(split + 1), id.slice(0, split));
  };
  const mediaEpochs: Record<SourceId, number> = { local: 0, server: 0 };
  let warming = 0;
  let artworkWorker: Promise<void> | undefined;
  let resumeArtwork: (() => void) | undefined;
  createEffect(() => {
    if (!nativePlayer.busy()) resumeArtwork?.();
  });
  const priorityImages = new Set<string>();
  const visibleArtwork = new Map<string, number>();
  const nearbyArtwork = new Map<string, number>();
  const homeArtwork = new Map<string, number>();
  let releaseHomeArtwork: (() => void) | undefined;
  let wakeHomeArtwork: (() => void) | undefined;
  function waitForHomeArtwork() {
    const release = () => {
      clearTimeout(timeout);
      if (releaseHomeArtwork !== release) return;
      releaseHomeArtwork = undefined;
      wakeHomeArtwork?.();
    };
    const timeout = setTimeout(release, 1500);
    releaseHomeArtwork = release;
    return release;
  }
  function prioritizeHomeArtwork(reference: string, kind: string) {
    const id = exactKey(reference, kind),
      cached = key(reference, kind);
    homeArtwork.set(id, (homeArtwork.get(id) ?? 0) + 1);
    if (!images[cached] || refreshingImages.has(cached)) {
      if (artworkWorker) wakeHomeArtwork?.();
      else void warmCovers();
    }
    return () => {
      const count = homeArtwork.get(id);
      if (count === 1) homeArtwork.delete(id);
      else if (count !== undefined) homeArtwork.set(id, count - 1);
    };
  }
  const refreshingImages = new Set<string>();
  function prioritizeImage(reference: string, kind: string) {
    const id = key(reference, kind);
    if ((images[id] && !refreshingImages.has(id)) || pending.has(id)) return;
    if (priorityImages.size >= 128) priorityImages.delete(priorityImages.values().next().value!);
    priorityImages.add(id);
  }
  function prioritizeVisibleArtwork(reference: string, kinds: readonly string[], nearby = false) {
    const priority = nearby ? nearbyArtwork : visibleArtwork;
    // Retain the observed edition, not the current alias destination.
    const ids = kinds.map((kind) => exactKey(reference, kind));
    for (const id of ids) priority.set(id, (priority.get(id) ?? 0) + 1);
    // Indexed label/album rows may not be present in the resident catalogue.
    if (
      !artworkWorker &&
      ids.some((id) => !images[resolvedKey(id)] && !imageErrors[resolvedKey(id)])
    )
      void warmCovers();
    return () => {
      for (const id of ids) {
        const count = priority.get(id);
        if (count === 1) priority.delete(id);
        else if (count !== undefined) priority.set(id, count - 1);
      }
    };
  }
  async function originalImage(
    reference: string,
    kind: string,
    signal: AbortSignal,
  ): Promise<FolderContent> {
    const exact = preferredCovers.reference(reference, kind);
    const origin = referenceSource(exact),
      owner = sessionFor(exact),
      policy = parental.viewScope();
    const current = () =>
      !signal.aborted &&
      owner === sessionFor(exact) &&
      policy === parental.viewScope() &&
      parental.available(origin) &&
      exact === preferredCovers.reference(reference, kind);
    if (!owner?.nativeSession || !current()) throw Error(t("Image originale indisponible."));
    const data = await originalArtworkAede(exact, kind, owner.nativeSession);
    if (!current()) throw Error(t("Image originale indisponible."));
    const bytes = new Uint8Array(data);
    const format = bytes[0] === 0x89 ? "png" : "jpeg";
    const url = URL.createObjectURL(new Blob([bytes], { type: `image/${format}` }));
    return {
      kind: "image",
      url,
      imageFacts: { format, bytes: bytes.byteLength },
      dispose: () => URL.revokeObjectURL(url),
    };
  }
  async function warmImage(reference: string, kind: string) {
    reference = preferredCovers.reference(reference, kind);
    const id = exactKey(reference, kind);
    if (images[id] && !refreshingImages.has(id)) return;
    const held = pending.get(id);
    if (held) return held;
    const source = referenceSource(reference);
    const sourceEpoch = mediaEpochs[source];
    const epoch = generation;
    const current = (): boolean =>
      epoch === generation && sourceEpoch === mediaEpochs[source] && pending.get(id) === work;
    const work: Promise<void> = (async () => {
      let unpublished: string | undefined;
      try {
        const bytes = await artworkAede(reference, kind);
        if (!current()) return;
        const data = new Uint8Array(bytes);
        const url = URL.createObjectURL(
          new Blob([data.buffer], { type: data[0] === 0x89 ? "image/png" : "image/jpeg" }),
        );
        unpublished = url;
        const image = new Image();
        image.src = url;
        await image.decode?.();
        if (!current()) return;
        const previous = images[id];
        forgetDecoded(id);
        resident.set(id, image);
        decodedPixels += pixels(image);
        while (decodedPixels > decodeBudget || resident.size > 192)
          forgetDecoded(resident.keys().next().value!);
        setImages(id, url);
        setImageErrors(id, "");
        refreshingImages.delete(id);
        unpublished = undefined;
        if (previous && previous !== url) URL.revokeObjectURL(previous);
      } catch (failure) {
        if (current())
          setImageErrors(id, failure instanceof Error ? failure.message : t("Image indisponible."));
      } finally {
        if (unpublished) URL.revokeObjectURL(unpublished);
        if (current()) {
          refreshingImages.delete(id);
          pending.delete(id);
        }
      }
    })();
    pending.set(id, work);
    await work;
  }
  async function refreshArtistImages(reference: string) {
    const owner = sessionFor(reference);
    if (
      !owner ||
      !reference.startsWith("artist:") ||
      !parental.available(referenceSource(reference))
    )
      throw new Error(t("Artiste indisponible pour ce compte."));
    const usage = await manageImageCache({ kind: "refresh_artist", reference });
    if (sessionFor(reference) !== owner)
      throw new Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
    for (const kind of ["portrait", "banner", "background", "logo"]) {
      const id = exactKey(reference, kind);
      pending.delete(id);
      priorityImages.delete(id);
      refreshingImages.delete(id);
      const previous = images[id];
      if (previous) URL.revokeObjectURL(previous);
      setImages(id, undefined);
      setImageErrors(id, undefined);
      forgetDecoded(id);
    }
    return usage;
  }
  function clearMedia(source?: SourceId, retain?: ReadonlySet<string>) {
    warming++;
    setMediaProgress([0, 0]);
    if (source) {
      mediaEpochs[source]++;
      const belongs = (id: string) => referenceSource(id.slice(id.indexOf(":") + 1)) === source;
      for (const id of priorityImages) if (belongs(id)) priorityImages.delete(id);
      for (const id of refreshingImages) if (belongs(id)) refreshingImages.delete(id);
      for (const [id, url] of Object.entries(images)) {
        if (!belongs(id)) continue;
        if (url && retain?.has(id)) {
          refreshingImages.add(id);
          continue;
        }
        if (url) URL.revokeObjectURL(url);
        setImages(id, undefined);
      }
      for (const id of Object.keys(imageErrors)) if (belongs(id)) setImageErrors(id, undefined);
      for (const id of resident.keys()) if (belongs(id) && !retain?.has(id)) forgetDecoded(id);
      for (const id of pending.keys()) if (belongs(id)) pending.delete(id);
      return;
    }
    generation++;
    priorityImages.clear();
    refreshingImages.clear();
    for (const url of Object.values(images)) {
      if (url) URL.revokeObjectURL(url);
    }
    for (const id of Object.keys(images)) setImages(id, undefined);
    for (const id of Object.keys(imageErrors)) setImageErrors(id, undefined);
    resident.clear();
    decodedPixels = 0;
    pending.clear();
  }
  async function warmCovers() {
    const wave = ++warming;
    const candidates = [
      ...(snapshot()?.labels ?? [])
        .filter((label) => label.logo === true)
        .map((label) => ({ ref: label.reference, kind: "logo" })),
      ...artists()
        .filter((a) => a.media?.logo)
        .map((a) => ({ ref: a.reference, kind: "logo" })),
      ...albums()
        .filter((a) => a.cover)
        .map((a) => ({ ref: a.reference, kind: "cover" })),
      ...artists()
        .filter((a) => a.media?.portrait)
        .map((a) => ({ ref: a.reference, kind: "portrait" })),
      ...artists().flatMap((a) => (a.coverRelease ? [{ ref: a.coverRelease, kind: "cover" }] : [])),
      ...artists()
        .filter((a) => a.media?.banner)
        .map((a) => ({ ref: a.reference, kind: "banner" })),
      ...artists()
        .filter((a) => a.media?.background)
        .map((a) => ({ ref: a.reference, kind: "background" })),
    ];
    const queue = new Map(candidates.map((row) => [exactKey(row.ref, row.kind), row]));
    const total = queue.size;
    const current = () => wave === warming;
    // A new page supersedes queued items, but waits for the current image.
    const previous = artworkWorker;
    wakeHomeArtwork?.();
    const worker = (async () => {
      await previous;
      if (!current()) return;
      const eligible = (id: string) => {
        const cached = resolvedKey(id);
        return !images[cached] || refreshingImages.has(cached);
      };
      for (const id of queue.keys()) if (!eligible(id)) queue.delete(id);
      const reportProgress = () => {
        const done = total - queue.size;
        setMediaProgress((previous) =>
          previous[0] === done && previous[1] === total ? previous : [done, total],
        );
      };
      reportProgress();
      const attemptedHome = new Set<string>();
      const attemptedVisible = new Set<string>();
      const background = queue.keys();
      while (current()) {
        // Let explicit playback commands reach the native host before starting another image IO.
        if (nativePlayer.busy()) {
          await new Promise<void>((resolve) => (resumeArtwork = resolve));
          resumeArtwork = undefined;
          continue;
        }
        const home = [...homeArtwork.keys()].find(
          (id) =>
            eligible(id) &&
            !attemptedHome.has(id) &&
            !!admittedSnapshot(referenceSource(id.slice(id.indexOf(":") + 1))),
        );
        if (home) {
          attemptedHome.add(home);
          const split = home.indexOf(":");
          await warmImage(home.slice(split + 1), home.slice(0, split));
          continue;
        }
        if (releaseHomeArtwork) {
          await new Promise<void>((resolve) => (wakeHomeArtwork = resolve));
          wakeHomeArtwork = undefined;
          continue;
        }
        const visible = [...new Set([...visibleArtwork.keys(), ...nearbyArtwork.keys()])]
          .filter(
            (id) =>
              eligible(id) &&
              !imageErrors[resolvedKey(id)] &&
              !attemptedHome.has(id) &&
              !attemptedVisible.has(id) &&
              !!admittedSnapshot(referenceSource(id.slice(id.indexOf(":") + 1))),
          )
          .slice(0, 2);
        if (visible.length) {
          await Promise.all(
            visible.map((id) => {
              queue.delete(id);
              attemptedVisible.add(id);
              priorityImages.delete(id);
              const split = id.indexOf(":");
              return warmImage(id.slice(split + 1), id.slice(0, split));
            }),
          );
          if (current()) reportProgress();
          continue;
        }
        if (!queue.size) {
          // A newly visible card may register before promise cleanup runs.
          // Publish idle now so that registration can start its own wave.
          artworkWorker = undefined;
          return;
        }
        const id = nextArtworkPriority(queue, priorityImages, eligible) ?? background.next().value!;
        const row = queue.get(id)!;
        queue.delete(id);
        attemptedVisible.add(id);
        priorityImages.delete(id);
        if (!attemptedHome.has(id)) await warmImage(row.ref, row.kind);
        if (current()) reportProgress();
      }
    })();
    artworkWorker = worker;
    try {
      await worker;
    } finally {
      if (artworkWorker === worker) artworkWorker = undefined;
    }
  }
  createEffect(() => {
    const chosen = preferredCovers.entries();
    untrack(() => {
      for (const reference of new Set(chosen.map(([, preferred]) => preferred)))
        prioritizeImage(reference, "cover");
      void warmCovers();
    });
  });
  const annotationsLoader = createAnnotationLoader({
    session: (owner) => (owner === "local" ? localSession() : serverSession()),
    request: (owner, offset, session) =>
      requestAede(
        "/api/me/v1/annotations",
        { offset: String(offset), limit: "200" },
        "GET",
        null,
        owner,
        session,
      ),
    clear: (owner) =>
      batch(() => {
        for (const ref of Object.keys(annotations))
          if (referenceSource(ref) === owner) setAnnotations(ref, undefined);
      }),
    publish: (owner, rows) => {
      if (!parental.available(owner)) return;
      batch(() => {
        for (const row of rows) setAnnotations(row.reference, row);
      });
    },
  });
  const annotationOwners: Record<SourceId, AccountSession | undefined> = {
    local: undefined,
    server: undefined,
  };
  createEffect(() => {
    const next = { local: localSession(), server: serverSession() };
    for (const owner of ["local", "server"] as const)
      if (annotationOwners[owner] !== next[owner]) {
        annotationOwners[owner] = next[owner];
        untrack(() => {
          if (player.ownsSource(owner)) player.reset();
        });
        bootstrap.invalidate(owner);
        untrack(() => annotationsLoader.reset(owner));
      }
  });
  onCleanup(annotationsLoader.dispose);
  const [lastSync, setLastSync] = createSignal<
    Partial<Record<SourceId, { session: AccountSession; at: number }>>
  >({});
  function lastSynchronizedAt(owner: SourceId) {
    const saved = lastSync()[owner];
    return saved && saved.session === sessionAt(owner) ? saved.at : undefined;
  }
  let synchronizing = false;
  let synchronizationDone: Promise<void> = Promise.resolve();
  async function sync(owner: SourceId = source(), signal?: AbortSignal) {
    const expected = sessionAt(owner);
    if (signal?.aborted) return;
    while (synchronizing) {
      await synchronizationDone;
      if (signal?.aborted || !bootstrap.active() || sessionAt(owner) !== expected) return;
    }
    if (!signal?.aborted && bootstrap.active()) await synchronize(owner, false, signal);
  }
  async function synchronize(
    owner: SourceId,
    background: boolean,
    signal?: AbortSignal,
  ): Promise<boolean> {
    if (!bootstrap.active() || busy() || synchronizing) return false;
    const account = sessionAt(owner);
    synchronizing = true;
    let complete = () => {};
    synchronizationDone = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const held = bootstrap.capture(owner);
    const current = () => !signal?.aborted && held();
    if (!background) {
      setBusy(true);
      setError("");
    }
    try {
      await parental.refresh(owner);
      if (!current() || !parental.available(owner)) return false;
      parentalSync.delete(owner);
      const policyEpoch = policyEpochs[owner];
      const raw = await syncAede(owner);
      if (!current() || policyEpochs[owner] !== policyEpoch || !parental.available(owner))
        return false;
      const value = parseSnapshot(raw);
      if (!parental.catalogVisible(owner, value))
        throw Error(t("Catalogue supervisé à actualiser. Synchronisez la bibliothèque."));
      const previous = admittedSnapshot(owner);
      const sameScope =
        // The managed-local authority survives its ephemeral loopback port.
        (owner === "local" || previous?.server === value.server) &&
        previous?.accountId === value.accountId &&
        !!previous?.parentalEnabled === !!value.parentalEnabled &&
        (!value.parentalEnabled || previous?.parentalRevision === value.parentalRevision);
      // SQLite snapshots omit paged rows. Keep resident media for the same native cache version.
      const sameIndexedVersion =
        sameScope &&
        previous !== undefined &&
        previous.scannedAt === value.scannedAt &&
        !!value.catalogueOnDemand &&
        previous.catalogueOnDemand?.revision === value.catalogueOnDemand.revision;
      if (!sameIndexedVersion) {
        const retained = sameScope
          ? new Set([
              ...value.albums.filter((row) => row.cover).map((row) => key(row.reference, "cover")),
              ...value.artists.flatMap((row) =>
                ["logo", "portrait", "banner", "background"]
                  .filter((kind) => row.media?.[kind as keyof NonNullable<typeof row.media>])
                  .map((kind) => key(row.reference, kind)),
              ),
              ...(value.labels ?? [])
                .filter((row) => row.logo)
                .map((row) => key(row.reference, "logo")),
            ])
          : undefined;
        clearMedia(owner, retained);
      }
      if (owner === "local") setLocalSnapshot(value);
      else setServerSnapshot(value);
      // Public artwork must not wait for private annotations or strand the other source on logout.
      void warmCovers();
      await annotationsLoader.load(owner);
      if (!current() || policyEpochs[owner] !== policyEpoch || !parental.available(owner))
        return false;
      if (account && sessionAt(owner) === account)
        setLastSync((previous) => ({ ...previous, [owner]: { session: account, at: Date.now() } }));
      return true;
    } catch (failure) {
      if (current())
        setError(failure instanceof Error ? failure.message : t("Synchronisation impossible."));
      return false;
    } finally {
      synchronizing = false;
      complete();
      if (!background) setBusy(false);
    }
  }
  createCatalogWatch({
    session: sessionAt,
    busy: () => busy() || synchronizing,
    read: (owner, session) => requestAede("/api/v1/library", {}, "GET", null, owner, session),
    refresh: (owner) => synchronize(owner, true),
    synchronizedRevision: (owner) =>
      lastSynchronizedAt(owner) === undefined
        ? undefined
        : admittedSnapshot(owner)?.catalogueOnDemand?.revision,
  });
  createEffect(() => {
    parentalEpochs.local[0]();
    parentalEpochs.server[0]();
    if (!busy()) {
      const next = [...parentalSync].find((owner) => sessionAt(owner));
      if (next) void sync(next);
    }
  });
  let disconnectingServer = false,
    connectingServer = false,
    serverOperation = 0;
  async function connect(
    server: string,
    username: string,
    password: string,
    certificate?: number[],
    accountChange = false,
  ) {
    if (
      !bootstrap.active() ||
      (startingLocal && !accountChange) ||
      (busy() && !(accountChange && startingLocal)) ||
      disconnectingServer
    )
      return;
    const operation = ++serverOperation;
    const current = () => bootstrap.active() && operation === serverOperation;
    connectingServer = true;
    bootstrap.invalidate("server");
    setBusy(true);
    setError("");
    let authenticated = false;
    try {
      // Revoke and halt the previous server account before admitting new credentials.
      if (serverSession()) await releaseServer();
      if (!current()) return;
      const account = await loginAede(server, username, password, certificate);
      // Native process ownership may survive a frontend reload; this retired context must not resume.
      if (!current()) return;
      setSession(account);
      authenticated = true;
      connection.start();
    } catch (failure) {
      if (!current()) return;
      let message = failure instanceof Error ? failure.message : t("Connexion impossible.");
      if (activeNativeSessionConflict(failure)) {
        try {
          const retained = await restoreAedeSession("server");
          if (retained && current() && !disconnectingServer && !serverSession()) {
            setSession(retained);
            connection.start();
          }
        } catch (recovery) {
          message += `\n${recovery instanceof Error ? recovery.message : String(recovery)}`;
        }
      }
      if (current()) setError(message);
    } finally {
      connectingServer = false;
      setBusy(false);
    }
    if (authenticated && current() && serverSession()) await sync("server");
  }
  async function releaseServer() {
    bootstrap.invalidate("server");
    batch(() => {
      setError("");
      connection.stop();
      setSession(undefined);
      annotationsLoader.reset("server");
    });
    try {
      await logoutAede();
    } finally {
      connection.stop();
      if (player.ownsSource("server")) player.reset();
      setSession(undefined);
    }
  }
  async function disconnect() {
    if (!bootstrap.active() || disconnectingServer) return;
    serverOperation++;
    disconnectingServer = true;
    try {
      await releaseServer();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Déconnexion interrompue."));
    } finally {
      disconnectingServer = false;
    }
  }
  let startingLocal = false,
    localOperation = 0;
  async function enableLocal() {
    if (!bootstrap.active() || startingLocal) return;
    startingLocal = true;
    const operation = ++localOperation;
    const current = () => bootstrap.active() && operation === localOperation;
    bootstrap.invalidate("local");
    setError("");
    try {
      const account = await startLocal();
      if (!current()) return;
      setLocalSession(account);
      if (!serverSession()) chooseSource("local");
      await sync("local");
    } catch (failure) {
      if (current())
        setError(failure instanceof Error ? failure.message : t("Moteur local indisponible."));
    } finally {
      startingLocal = false;
    }
  }
  async function stopForAccountChange() {
    await mtv.stop();
    albumVideo.stop();
    radio.stop();
    podcast.stop();
    await networkAudio.stop();
    if (networkAudio.active())
      throw Error(t("Arrêtez la diffusion réseau avant de changer de compte."));
    await presentation.stop();
    await player.action("stop");
  }
  async function initializeLocalAccount(username: string, password: string) {
    if (!bootstrap.active()) throw Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
    const owner = localSession();
    if (busy() || startingLocal) throw Error(t("Une opération est déjà en cours."));
    if (!owner || owner.account.role !== "admin")
      throw Error(t("Reconnectez un compte administrateur local avant l’initialisation."));
    startingLocal = true;
    const operation = ++localOperation;
    const current = () => bootstrap.active() && operation === localOperation;
    bootstrap.invalidate("local");
    setBusy(true);
    setError("");
    try {
      await stopForAccountChange();
      if (!current() || owner !== localSession())
        throw Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
      const account = await initializeLocalAccountNative(username, password, owner);
      if (!current()) return;
      batch(() => {
        setLocalSession(account);
        annotationsLoader.reset("local");
        chooseSource("local");
      });
    } finally {
      startingLocal = false;
      setBusy(false);
    }
    if (current()) await sync("local");
  }
  async function switchAccount(
    target: SourceId,
    server: string,
    username: string,
    password: string,
  ) {
    if (!bootstrap.active()) throw Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
    if (busy() || startingLocal) throw Error(t("Une opération est déjà en cours."));
    // Reserve the transition before stopping asynchronous media, across both sources.
    const attempt = target === "local" ? localOperation : serverOperation;
    startingLocal = true;
    setBusy(true);
    setError("");
    try {
      await stopForAccountChange();
      if (
        !bootstrap.active() ||
        attempt !== (target === "local" ? localOperation : serverOperation)
      )
        return;
      if (target === "server") {
        // Keep the existing transition reserved through credential admission.
        await connect(server, username, password, undefined, true);
        if (error()) throw Error(error());
        if (serverSession()?.account.username.toLowerCase() !== username.trim().toLowerCase())
          throw Error(t("Connexion impossible."));
        chooseSource("server");
        return;
      }
      const operation = ++localOperation;
      bootstrap.invalidate("local");
      try {
        // Native logout retires ownership before its fallible cleanup; retire the UI with it.
        batch(() => {
          setLocalSession(undefined);
          annotationsLoader.reset("local");
        });
        await logoutAede("local");
        if (!bootstrap.active() || operation !== localOperation) return;
        const account = await loginLocalAccount(username, password);
        if (!bootstrap.active() || operation !== localOperation) return;
        setLocalSession(account);
        chooseSource("local");
      } catch (failure) {
        if (bootstrap.active() && operation === localOperation)
          setError(failure instanceof Error ? failure.message : String(failure));
        throw failure;
      }
    } finally {
      startingLocal = false;
      setBusy(false);
    }
    if (localSession()) await sync("local");
  }
  async function disableLocal() {
    if (!bootstrap.active()) return;
    // A late shutdown reply must not clear a newer local login or its feedback.
    const operation = ++localOperation;
    const current = () => bootstrap.active() && operation === localOperation;
    bootstrap.invalidate("local");
    batch(() => {
      setError("");
      setLocalSession(undefined);
      annotationsLoader.reset("local");
    });
    try {
      await stopLocal();
      if (!current()) return;
      setLocalSession(undefined);
      if (player.ownsSource("local")) player.reset();
      if (source() === "local") chooseSource("server");
    } catch (failure) {
      if (current())
        setError(failure instanceof Error ? failure.message : t("Arrêt local impossible."));
    }
  }
  onMount(() => {
    if (!demo) void restoreLibraries().finally(() => setRestoringSessions(false));
  });
  async function restoreLibraries() {
    let admitted = false;
    for (const owner of ["server", "local"] as const)
      admitted = (await bootstrap.load(owner)) || admitted;
    if (!bootstrap.active()) return;
    if (admitted) void warmCovers();
    for (const owner of ["server", "local"] as const) {
      const restored = await bootstrap.restoreSession(
        owner,
        restoreAedeSession,
        (source, session) => {
          if (source === "server") {
            setSession(session);
            connection.start();
          } else {
            setLocalSession(session);
            if (!serverSession()) chooseSource("local");
          }
        },
      );
      if (restored && bootstrap.active()) await sync(owner);
    }
    if (!bootstrap.unused("local")) return;
    try {
      const status = await localStatus();
      if (bootstrap.unused("local") && status.enabled && !status.interactive_login)
        await enableLocal();
    } catch (failure) {
      if (bootstrap.unused("local"))
        setError(failure instanceof Error ? failure.message : t("Cache inaccessible."));
    }
  }
  onCleanup(() => {
    connection.stop();
    clearMedia();
    releaseHomeArtwork?.();
    resumeArtwork?.();
  });
  const missing = createMissingCatalog(localSession, serverSession, admittedSnapshot);
  const [missingImageVersion, bumpMissingImages] = createSignal(0);
  const missingArtwork = createMissingCoverLoader(
    sessionFor,
    missing.supportsCover,
    missingCoverAede,
    () => bumpMissingImages((v) => v + 1),
  );
  createEffect(() => {
    localSession();
    serverSession();
    missingArtwork.prune();
  });
  onCleanup(missingArtwork.dispose);

  function listeningCheckpoint(source: SourceId, confirmedOnly = true) {
    const current = nativePlayer.state();
    if (
      !current.reference ||
      current.source === "cd" ||
      referenceSource(current.reference) !== source
    )
      return;
    if (current.transport === "pcm" && current.history_revision !== undefined)
      return current.history_revision > 0
        ? `pcm:${current.queue_id}:${current.history_revision}`
        : undefined;
    if (current.history_confirmed)
      return `legacy:${current.queue_id}:${current.index}:${current.reference}`;
    if (!confirmedOnly) return `${current.queue_id}:${current.index}:${current.reference}`;
  }
  const listenBrainz = createListenBrainz({
    native: isNative(),
    session: (source) => (source === "local" ? localSession() : serverSession()),
    checkpoint: (source) => listeningCheckpoint(source),
    playing: (source) => {
      const state = nativePlayer.state();
      return (
        state.status === "playing" &&
        !!state.reference &&
        state.source !== "cd" &&
        referenceSource(state.reference) === source
      );
    },
  });
  const listenLater = createListenLater({
    session: (owner) => {
      parentalEpochs[owner][0]();
      return parental.available(owner) ? sessionAt(owner) : undefined;
    },
    publication: (source, owner) => {
      const snapshot = admittedSnapshot(source);
      if (snapshot?.accountId === owner.account.id)
        return snapshot.catalogueOnDemand?.revision ?? snapshot.scannedAt;
    },
    checkpoint: (source) => listeningCheckpoint(source, false) ?? "",
    failure: setError,
  });
  const idleSession = createSessionIdle({
    sessions: () =>
      demo
        ? []
        : (["local", "server"] as const).flatMap((source) => {
            const owner = sessionAt(source);
            return owner ? [{ source, owner }] : [];
          }),
    playing: () =>
      anyAudioPlaying(
        player.state().status,
        radio.status(),
        podcast.status(),
        albumVideo.status(),
      ) ||
      (mtv.active() && !mtv.paused()) ||
      dvd.playing(),
    disconnect: async (source, owner) => {
      if (sessionAt(source) !== owner) return;
      if (source === "local") await disableLocal();
      else await disconnect();
      if (sessionAt(source) === owner) throw Error(error() || "Automatic logout was not confirmed");
    },
    keepAlive: (source, owner) =>
      requestAede("/api/auth/v1/session", {}, "GET", null, source, owner),
  });
  const tagEditor = createTagEditor({
    pictures: async (scope) =>
      !!scope.owner &&
      (await sourceCapabilities(scope.source, scope.owner)).includes("file_tag_pictures_v1"),
    identify: async (scope) =>
      !!scope.owner &&
      (await sourceCapabilities(scope.source, scope.owner)).includes("file_tags_identify_v1"),
    cached: async (scope) =>
      !!scope.owner &&
      (await sourceCapabilities(scope.source, scope.owner)).includes("file_tags_cache_v1"),
    scope: () => ({ source: source(), owner: session() }),
    request: (path, body, scope) => requestAede(path, {}, "POST", body, scope.source, scope.owner),
    rescan: (scope) =>
      scans.start(scope.source, (owner) =>
        requestAede("/api/admin/v1/scan", {}, "POST", {}, scope.source, owner),
      ),
  });
  const applicationControls = createApplicationControls();
  const audioChain = createAudioChainObserver({
    owner: session,
    route: diagnosticRoute,
    read: () =>
      diagnosticRoute() === "network"
        ? Promise.resolve(networkAudio.observation())
        : playbackState(),
  });
  const value: Library = {
    audioChain,
    dvd,
    applicationControls,
    tagEditor,
    accountChanging: () => startingLocal || connectingServer || disconnectingServer,
    mtv,
    mediaDsp,
    streamingSuspended,
    prepareStreaming: async (admitted) => {
      const owner = session(),
        origin = source(),
        intent = ++streamingIntent;
      const current = () =>
        admitted() && intent === streamingIntent && owner === session() && origin === source();
      await preparePlaybackSource("streaming", current);
      if (!current()) throw Error(t("La sortie audio a changé."));
      await mediaDsp.prepare(current, "embedded");
      if (!current()) throw Error(t("La sortie audio a changé."));
    },
    listenBrainz,
    radioListenLater,
    albumVideo,
    externalListening,
    parental,
    savedSettings,
    idleSession,
    queueLyrics,
    lyricsTiming,
    albumLyrics,
    missing,
    missingArtwork: {
      image: (row) => {
        missingImageVersion();
        return missingArtwork.image(row);
      },
      error: (row) => {
        missingImageVersion();
        return missingArtwork.error(row);
      },
      load: missingArtwork.load,
      cancel: missingArtwork.cancel,
      status: (row) => {
        missingImageVersion();
        return missingArtwork.status(row);
      },
    },
    tasks,
    scans,
    sleepTimer,
    alarms,
    displayAwake,
    playbackMeter: createPlaybackMeterPreference(),
    radio,
    radioTrack,
    podcast,
    podcastListened,
    podcastDirectory,
    podcastSubscriptions: {
      ...podcastListened,
      feeds: () => podcastListened.feeds().filter((feed) => parental.podcastAllowed(feed.url)),
    },
    presentation,
    television,
    networkAudio,
    player,
    listeningCheckpoint,
    artists,
    albums,
    demo,
    session,
    serverSession,
    restoringSessions,
    localSession,
    source,
    origins,
    advancedSearch,
    globalSearch,
    globalRadioSearch,
    globalPodcastSearch,
    trackSources,
    rememberCatalogue,
    chooseSource,
    sessionFor,
    enableLocal,
    disableLocal,
    switchAccount,
    initializeLocalAccount,
    busy,
    connected,
    error,
    snapshot,
    publicSnapshot: admittedSnapshot,
    serverCache: serverSnapshot,
    serverCacheHidden,
    setServerCacheHidden,
    clearServerCache,
    connect,
    sync,
    lastSynchronizedAt,
    disconnect,
    refreshPreferredCovers: preferredCovers.refresh,
    image: (ref, kind) =>
      admittedSnapshot(referenceSource(ref)) ? images[key(ref, kind)] : undefined,
    originalImage,
    imageError: (ref, kind) => imageErrors[key(ref, kind)],
    warmImage,
    refreshArtistImages,
    prioritizeImage,
    prioritizeVisibleArtwork,
    prioritizeHomeArtwork,
    waitForHomeArtwork,
    mediaProgress,
    mediaErrors: () => Object.values(imageErrors).filter(Boolean).length,
    annotations,
    annotationStatus: annotationsLoader.status,
    refreshAnnotations: annotationsLoader.load,
    tagPreferences,
    listenLater,
    updateAnnotation: (ref, value) => {
      if (!sessionFor(ref) || !parental.available(referenceSource(ref))) return;
      const checked = value === null ? null : parseAnnotation(value, ref);
      annotationsLoader.updated(ref, checked);
      const changed = JSON.stringify(annotations[ref] ?? null) !== JSON.stringify(checked);
      setAnnotations(ref, checked ?? undefined);
      if (changed) globalSearch.invalidate();
    },
  };
  installLibraryApplicationControls(value);
  installMediaApplicationControls(value);
  createLocalPlayerControl(value, (error) => console.error("Local player relay", error));
  return <Context.Provider value={value}>{props.children}</Context.Provider>;
}
export function useLibrary(): Library {
  const context = useContext(Context);
  if (!context) throw new Error("LibraryProvider manquant.");
  return context;
}
