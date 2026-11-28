import { IconButton } from "../../packages/ui/IconButton";
import { PodcastPreview } from "../components/PodcastPreview";
import type { Podcast } from "../podcasts/feed";
import { PodcastDiscovery } from "../components/PodcastDiscovery";
import { PodcastsView } from "../components/PodcastsView";
import { PodcastFeedDialog } from "../components/PodcastFeedDialog";
import { DownloadButton } from "../components/DownloadButton";
import { AccountNotice } from "../components/AccountNotice";
import { PageLoader } from "../components/PageLoader";
import { Feedback } from "../components/Feedback";
import { createSignal, createMemo, createEffect, on, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createEpisodeDownloads } from "../podcasts/downloads";
import {
  readPodcastFeed,
  resolvePodcastFeed,
  downloadPodcastEpisode,
  hasWebServices,
} from "../platform/desktop";
import { RefreshButton } from "../components/RefreshButton";
import { PodcastEpisodeList } from "../components/PodcastEpisodeList";
import { Icon } from "../components/Icon";
import { createPodcastReader } from "../podcasts/reader";
/** Selecting a retained subscription refreshes its metadata without starting an episode. */
export function PodcastsPage(props: { query: string; initialShow?: string | undefined }) {
  const library = useLibrary(),
    subscriptions = library.podcastSubscriptions,
    [url, setUrl] = createSignal(""),
    [feedDialog, setFeedDialog] = createSignal(false),
    [directorySelection, setDirectorySelection] = createSignal(""),
    discover = library.podcastDirectory.discover,
    setDiscover = library.podcastDirectory.setDiscover,
    [focused, setFocused] = createSignal(false),
    [preview, setPreview] = createSignal<Podcast>(),
    [selected, setSelected] = createSignal(subscriptions.feeds()[0]?.url ?? "");
  const owner = createMemo(() => ({
    session: library.session(),
    source: library.source(),
    policy: library.parental.viewScope(),
  }));
  const {
    busy,
    error,
    load,
    subscribe,
    refreshAll,
    cancel: cancelLoad,
  } = createPodcastReader({
    owner,
    selected,
    writable: subscriptions.writable,
    capture: subscriptions.capture,
    resolve: resolvePodcastFeed,
    read: readPodcastFeed,
    allowed: (value) => library.parental.podcastAllowed(value),
    previewed: (data) => {
      setPreview(data);
      setFocused(true);
      setFeedDialog(false);
      setUrl("");
    },
    saved: (data) => {
      if (busy() === "refresh") return;
      setPreview(undefined);
      setSelected(data.url);
      setUrl("");
      setDiscover(false);
    },
  });
  const refreshIdentity = createMemo(() => ({ owner: owner(), selected: selected() }));
  const downloads = createEpisodeDownloads(async (url, title) => {
    if (!library.parental.available() || library.parental.status()?.policy.enabled)
      throw Error(t("Le téléchargement des épisodes est indisponible pour un compte supervisé."));
    return downloadPodcastEpisode(url, title);
  }, owner);
  type Actor = ReturnType<typeof subscriptions.capture>;
  const [removal, setRemoval] = createSignal<{ url: string; title: string; actor: Actor }>();
  const unsubscribe = {
    pending: () => (removal()?.actor.current() ? removal() : undefined),
    cancel: () => setRemoval(undefined),
    ask: (feed: { url: string; title: string }) =>
      setRemoval({ ...feed, actor: subscriptions.capture() }),
    async confirm() {
      const held = removal();
      if (!held || !held.actor.current()) return;
      if ((await held.actor.remove(held.url)) && held.actor.current() && removal() === held) {
        setRemoval(undefined);
        setSelected(subscriptions.feeds()[0]?.url ?? "");
        if (!subscriptions.feeds().length) {
          setFocused(false);
          setDiscover(true);
        }
      }
    },
  };
  createEffect(
    on(owner, () => {
      setUrl("");
      setFeedDialog(false);
      setDirectorySelection("");
      setPreview(undefined);
      setSelected("");
      setFocused(false);
      unsubscribe.cancel();
    }),
  );
  createEffect(() => {
    const rows = subscriptions.feeds();
    if (!rows.some((row) => row.url === selected())) setSelected(rows[0]?.url ?? "");
  });
  createEffect(
    on([owner, () => subscriptions.feeds().length, subscriptions.loading], ([, count, loading]) => {
      if (!loading) library.podcastDirectory.setDefaultDiscover(count === 0);
    }),
  );
  createEffect(
    on(
      () => props.initialShow,
      (show) => {
        if (!show) return;
        const saved = subscriptions.feeds().find((row) => row.url === show);
        if (saved && library.parental.podcastAllowed(saved.url)) {
          setDiscover(false);
          openSubscription(saved.url);
          return;
        }
        setDiscover(true);
        void load(show, "preview");
      },
    ),
  );
  const feed = () => subscriptions.feeds().find((f) => f.url === selected());
  const active = () => preview() ?? (discover() ? undefined : feed());
  const cards = createMemo(() =>
    subscriptions
      .feeds()
      .map((row) => ({ url: row.url, title: row.title, author: row.author, artwork: row.image })),
  );
  const episodes = (current: Podcast) =>
    current.episodes.filter((e) =>
      `${e.title} ${e.summary}`.toLocaleLowerCase().includes(props.query.toLocaleLowerCase()),
    );
  const episodeScope = createMemo(() => ({
    owner: owner(),
    feed: active()?.url,
    query: props.query,
  }));
  const episodeList = (current: Podcast) => (
    <PodcastEpisodeList
      episodes={episodes(current)}
      scope={episodeScope()}
      listened={
        library.podcastListened.ready()
          ? (row) => library.podcastListened.has(current.url, row.id)
          : undefined
      }
      onListened={
        library.podcastListened.writable()
          ? (row, listened) =>
              void (listened
                ? library.podcastListened.mark(current.url, row.id)
                : library.podcastListened.unmark(current.url, row.id))
          : undefined
      }
      marking={library.podcastListened.pending()}
      actions={(row) => (
        <>
          <DownloadButton
            label={t("Télécharger {0}", row.title)}
            identity={owner()}
            disabled={
              !hasWebServices() ||
              !library.parental.available() ||
              !!library.parental.status()?.policy.enabled ||
              (!!downloads.busy() && downloads.busy() !== row.url)
            }
            busy={downloads.busy() === row.url}
            onClick={() => downloads.save(row.url, row.title)}
          />
          <IconButton
            class="icon-button quiet"
            label={t("Lire {0}", row.title)}
            icon={<Icon name="play" />}
            onClick={() => void library.podcast.start(current, row)}
          />
        </>
      )}
    />
  );
  function openSubscription(value: string) {
    cancelLoad();
    setPreview(undefined);
    unsubscribe.cancel();
    setSelected(value);
    setFocused(true);
    const retained = subscriptions.feeds().find((feed) => feed.url === value);
    if (retained && hasWebServices() && subscriptions.writable())
      void load(retained.url, "refresh", retained.image);
  }
  function backToList() {
    cancelLoad();
    setFocused(false);
    setPreview(undefined);
    setDirectorySelection("");
    unsubscribe.cancel();
  }
  function changeView(value: boolean) {
    cancelLoad();
    setFocused(false);
    setPreview(undefined);
    setDirectorySelection("");
    unsubscribe.cancel();
    setDiscover(value);
  }
  return (
    <>
      <PodcastsView
        discover={discover()}
        focused={focused()}
        onBack={backToList}
        busy={!!busy()}
        feeds={cards()}
        selected={preview()?.url ?? selected()}
        onDiscover={changeView}
        onSelect={openSubscription}
        onOpenFeed={() => {
          unsubscribe.cancel();
          setFeedDialog(true);
        }}
        subscriptionActions={
          <Show when={subscriptions.feeds().some((feed) => !feed.image)}>
            <RefreshButton
              identity={owner()}
              label={t("Récupérer les pochettes manquantes")}
              busy={busy() === "refresh"}
              disabled={
                !hasWebServices() || !subscriptions.writable() || (!!busy() && busy() !== "refresh")
              }
              onCancel={cancelLoad}
              onRefresh={() => refreshAll(subscriptions.feeds().filter((feed) => !feed.image))}
            />
          </Show>
        }
        feedback={
          <>
            <Show when={subscriptions.loading()}>
              <PageLoader />
            </Show>
            <AccountNotice />
            <Show when={error() || subscriptions.error() || library.podcastListened.error()}>
              <Feedback
                error
                message={error() || subscriptions.error() || library.podcastListened.error()}
              />
            </Show>
            <Feedback
              message={downloads.message()}
              error={downloads.failed()}
              onClose={downloads.dismiss}
            />
            <Show when={downloads.busy()}>
              <p class="job-activity" role="status">
                <span class="spinner" aria-hidden="true" />
                {t("Téléchargement de l’épisode…")}
              </p>
            </Show>
          </>
        }
        discovery={
          <Show when={discover()}>
            <PodcastDiscovery
              directory={library.podcastDirectory}
              selected={directorySelection()}
              canSubscribe={subscriptions.writable()}
              subscribing={!!busy()}
              onChoose={(show) => {
                setPreview(undefined);
                setDirectorySelection(show.url);
                void load(show.url, "preview", show.artwork ?? undefined);
              }}
            />
          </Show>
        }
        detail={
          <Show when={active()}>
            {(current) => (
              <PodcastPreview
                feed={current()}
                subscribed={subscriptions.feeds().some((row) => row.url === current().url)}
                canSubscribe={subscriptions.writable() && (!busy() || busy() === "subscribe")}
                busy={busy() === "subscribe"}
                onSubscribe={() => void subscribe(current())}
                onUnsubscribe={() => unsubscribe.ask(current())}
                actions={
                  <Show when={!preview()}>
                    <RefreshButton
                      identity={refreshIdentity()}
                      label={t("Actualiser les épisodes")}
                      busy={busy() === "refresh"}
                      disabled={
                        (!!busy() && busy() !== "refresh") ||
                        !hasWebServices() ||
                        !subscriptions.writable()
                      }
                      onCancel={cancelLoad}
                      onRefresh={() => load(current().url, "refresh", current().image)}
                    />
                  </Show>
                }
              >
                <Show when={unsubscribe.pending()}>
                  {(pending) => (
                    <div
                      class="podcast-confirmation"
                      role="group"
                      aria-label={t("Confirmer le désabonnement")}
                    >
                      <span>{t("Se désabonner de « {0} » ?", pending().title)}</span>
                      <button
                        disabled={!!busy() || !subscriptions.writable()}
                        onClick={() => void unsubscribe.confirm()}
                      >
                        {t("Confirmer")}
                      </button>
                      <button
                        disabled={!!busy() || !subscriptions.writable()}
                        onClick={unsubscribe.cancel}
                      >
                        {t("Annuler")}
                      </button>
                    </div>
                  )}
                </Show>
                {episodeList(current())}
              </PodcastPreview>
            )}
          </Show>
        }
      />
      <Show when={feedDialog()}>
        <PodcastFeedDialog
          error={error()}
          url={url()}
          busy={busy() === "preview"}
          disabled={!!busy() || !hasWebServices()}
          onInput={setUrl}
          onPreview={() => void load(url(), "preview")}
          onClose={() => {
            cancelLoad();
            setFeedDialog(false);
            setUrl("");
          }}
        />
      </Show>
    </>
  );
}
