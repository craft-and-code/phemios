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
/** RSS subscriptions stay usable offline; adding/updating is explicit and never starts an episode. */
export function PodcastsPage(props: { query: string }) {
  const library = useLibrary(),
    subscriptions = library.podcastSubscriptions,
    [url, setUrl] = createSignal(""),
    [feedDialog, setFeedDialog] = createSignal(false),
    [directorySelection, setDirectorySelection] = createSignal(""),
    [discover, setDiscover] = createSignal(false),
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
      setFeedDialog(false);
      setUrl("");
    },
    saved: (data) => {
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
      unsubscribe.cancel();
    }),
  );
  createEffect(() => {
    const rows = subscriptions.feeds();
    if (!rows.some((row) => row.url === selected())) setSelected(rows[0]?.url ?? "");
  });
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
      listened={(row) => library.podcastListened.has(current.url, row.id)}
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
          <button
            class="icon-button quiet"
            aria-label={t("Lire {0}", row.title)}
            title={t("Lire {0}", row.title)}
            onClick={() => void library.podcast.start(current, row)}
          >
            <Icon name="play" />
          </button>
        </>
      )}
    />
  );
  function changeView(value: boolean) {
    cancelLoad();
    setPreview(undefined);
    setDirectorySelection("");
    unsubscribe.cancel();
    setDiscover(value);
  }
  return (
    <>
      <PodcastsView
        discover={discover()}
        busy={!!busy()}
        feeds={cards()}
        selected={preview()?.url ?? selected()}
        onDiscover={changeView}
        onSelect={(value) => {
          cancelLoad();
          setPreview(undefined);
          unsubscribe.cancel();
          setSelected(value);
        }}
        onOpenFeed={() => {
          unsubscribe.cancel();
          setFeedDialog(true);
        }}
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
              owner={owner}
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
                canSubscribe={subscriptions.writable()}
                busy={busy() === "subscribe"}
                onBack={
                  preview()
                    ? () => {
                        cancelLoad();
                        setPreview(undefined);
                        setDirectorySelection("");
                      }
                    : undefined
                }
                onSubscribe={() => void subscribe(current())}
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
                    <button
                      class="icon-button quiet icon-close"
                      disabled={!!busy() || !subscriptions.writable()}
                      aria-label={t("Se désabonner")}
                      title={t("Se désabonner")}
                      onClick={() => unsubscribe.ask(current())}
                    >
                      <Icon name="close" />
                    </button>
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
