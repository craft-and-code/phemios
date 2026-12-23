import { createMediaLevel } from "../library/media-level";
import { radioQueueOccurrence } from "../library/playback-display";
import { createSortScrollRetention } from "../navigation/sort-scroll";
import { CatalogueArtwork } from "./CatalogueArtwork";
import { StationLogo } from "./StationLogo";
import { loadRadioLogo } from "../radio/logo-provider";
import { queueSearch } from "../library/personal-search";
import { AccountNotice } from "./AccountNotice";
import { collectionDuration } from "../library/detail-format";
import { createQueueDurationRead } from "../library/queue-duration-read";
import { createMemo } from "solid-js";
import { PlaybackQueueView } from "./PlaybackQueueView";
import { QueueTrackRow } from "./QueueTrackRow";
import { createQueueDrag } from "./queue-drag";
import { QueueClearButton } from "./QueueClearButton";
import { createQueueTitleFilter, QueueTitleFilter } from "./QueueTitleFilter";
import { QueueLyrics } from "./QueueLyrics";
import { QueueAdd } from "./QueueAdd";
import { QueueCollection } from "./QueueCollection";
import { locale } from "../i18n";
import { createSignal, For, Show, onCleanup, onMount, type JSX } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { originalQueueOrder } from "../library/queue-order";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
/** Occurrence edits share the native queue generation and leave the current audio untouched. */
export function PlaybackQueue(props: {
  onClose?: (() => void) | undefined;
  standalone?: boolean;
  query?: string;
  navigation?: JSX.Element;
}) {
  const library = useLibrary(),
    player = library.player,
    lyrics = library.queueLyrics,
    [feedbackHost, setFeedbackHost] = createSignal<HTMLElement>(),
    [visible, setVisible] = createSignal(100),
    [adding, setAdding] = createSignal(false);
  const sortScroll = createSortScrollRetention();
  onMount(lyrics.revalidate);
  const duration = createQueueDurationRead(player.queue, library.publicSnapshot, (source) =>
    source === "local" ? library.localSession() : library.serverSession(),
  );
  const connected = () =>
    player.activeMixedQueue() ||
    !!library.localSession() ||
    !!library.serverSession() ||
    player.isCd();
  const positions = createMemo(
    () => new Map(player.queue().map((row, index) => [row.index, index + 1])),
  );
  const titleFilter = createQueueTitleFilter(() => player.queue().length);
  const filtered = () => !!(props.query?.trim() || titleFilter.value().trim());
  const matched = createMemo(() =>
    queueSearch(player.queue(), props.query ?? "", titleFilter.value()),
  );
  const durationLabel = () => {
    if (!duration.hasTracks() || duration.pending()) return;
    const total = duration.total();
    const label = collectionDuration(total.milliseconds);
    return total.unknown ? `${label} · ${t("{0} durées inconnues", total.unknown)}` : label;
  };
  const liveRadioIndex = createMemo(() =>
    ["playing", "paused", "connecting"].includes(library.radio.status())
      ? radioQueueOccurrence(
          player.queue(),
          library.radio.station()?.uuid,
          player.radioQueueActive() ? player.state().index : undefined,
        )
      : undefined,
  );
  const radioLevel = createMediaLevel(
    () =>
      liveRadioIndex() !== undefined && library.radio.status() === "playing"
        ? library.radio.station()?.uuid
        : undefined,
    library.radio.sample,
  );
  const grips = new Map<number, HTMLButtonElement>();
  let disposed = false;
  onCleanup(() => {
    disposed = true;
    grips.clear();
  });
  const reorderable = () =>
    !filtered() &&
    !player.busy() &&
    player.state().device !== "@hqplayer" &&
    player.queue().length > 1;
  const orderHint = (label: string) =>
    filtered() ? t("Effacez la recherche pour réorganiser la liste.") : label;
  const order = () => player.queue().map((row) => row.index);
  const drag = createQueueDrag({
    enabled: reorderable,
    order: () => order(),
    id: () => player.state().queue_id,
    onReorder: reorder,
  });
  const protectedOccurrence = (index: number) =>
    index !== player.state().index &&
    ["playing", "connecting"].includes(player.state().status) &&
    player.state().protected_occurrences?.includes(index) === true;
  function reorder(next: number[], id = player.state().queue_id, focusIndex?: number) {
    if (reorderable())
      void player.action("queue", { queue_id: id, order: next }).then(() => {
        if (
          focusIndex !== undefined &&
          id === player.state().queue_id &&
          document.activeElement === document.body
        )
          grips.get(focusIndex)?.focus();
      });
  }
  return (
    <PlaybackQueueView
      standalone={props.standalone}
      headerVisible={connected()}
      count={player.queue().length}
      matchedCount={filtered() ? matched().length : undefined}
      duration={durationLabel()}
      onClose={props.onClose}
      navigation={props.navigation}
      titleFilter={<QueueTitleFilter filter={titleFilter} />}
      endActions={
        <>
          <QueueCollection />
          <QueueClearButton
            count={player.queue().length}
            standalone={props.standalone}
            busy={player.busy()}
            clearing={player.clearing()}
            onClear={() => {
              void player.clearQueue().then((cleared) => {
                if (cleared) {
                  drag.cancel();
                  grips.clear();
                  setVisible(100);
                }
              });
            }}
          />
        </>
      }
      actions={
        <>
          <button
            class="icon-button quiet"
            aria-label={t("Ajouter à la liste de lecture")}
            title={t("Ajouter à la liste de lecture")}
            disabled={player.isCd()}
            aria-expanded={adding()}
            aria-pressed={adding()}
            onClick={() => setAdding(!adding())}
          >
            <Icon name="plus" />
          </button>
          <button
            class="icon-button quiet"
            disabled={!reorderable() || player.queue().length < 2}
            aria-label={t("Rétablir l’ordre initial de la liste de lecture")}
            title={orderHint(t("Rétablir l’ordre initial de la liste de lecture"))}
            onClick={() => reorder(originalQueueOrder(order()))}
          >
            <Icon name="ordered" />
          </button>
          <button
            class="icon-button quiet"
            disabled={!reorderable() || player.queue().length < 2}
            aria-label={t("Trier la liste de lecture par titre")}
            title={orderHint(t("Trier la liste de lecture par titre"))}
            onClick={() =>
              reorder(
                [...player.queue()]
                  .sort((a, b) => a.title.localeCompare(b.title, locale()) || a.index - b.index)
                  .map((row) => row.index),
              )
            }
          >
            <Icon name="alphabet" />
          </button>
          <button
            class="icon-button quiet"
            disabled={!reorderable() || player.queue().length < 2}
            aria-label={t("Inverser la liste de lecture")}
            title={orderHint(t("Inverser la liste de lecture"))}
            onPointerDown={sortScroll.capture}
            onKeyDown={sortScroll.capture}
            onClick={(event) => sortScroll.run(event, () => reorder(order().reverse()))}
          >
            <Icon name="reverse" />
          </button>
          <QueueLyrics feedbackHost={feedbackHost} />
        </>
      }
      search={
        <Show when={adding()}>
          <QueueAdd onClose={() => setAdding(false)} />
        </Show>
      }
      notices={
        <>
          <Show when={props.standalone}>
            <AccountNotice connected={connected()} />
          </Show>
          <div class="queue-notices" ref={setFeedbackHost} />
          <Show when={player.error()}>
            <Feedback error message={player.error()} />
          </Show>
        </>
      }
    >
      <ol data-sort-scroll>
        <For each={matched().slice(0, visible())}>
          {(row) => (
            <QueueTrackRow
              row={row}
              durationMs={duration.durationMs(row.reference)}
              position={positions().get(row.index)!}
              total={player.queue().length}
              standalone={props.standalone}
              cover={
                row.radio ? (
                  <StationLogo uuid={row.radio.uuid} image={row.radio.image} load={loadRadioLogo} />
                ) : props.standalone || row.video ? (
                  <Show
                    when={row.album?.reference}
                    fallback={<Icon name={row.video ? "video" : "disc"} />}
                  >
                    {(reference) => (
                      <CatalogueArtwork
                        reference={reference()}
                        class="queue-catalogue-artwork"
                        fallbackIcon={row.video ? "video" : undefined}
                      />
                    )}
                  </Show>
                ) : undefined
              }
              status={
                row.radio
                  ? row.index === liveRadioIndex()
                    ? (library.radio.status() as "playing" | "paused" | "connecting")
                    : undefined
                  : ["playing", "paused", "connecting"].includes(player.visualState().status) &&
                      row.index === player.state().index
                    ? (player.visualState().status as "playing" | "paused" | "connecting")
                    : undefined
              }
              level={
                row.radio
                  ? radioLevel()
                  : row.video
                    ? library.albumVideo.level()
                    : player.visualState().level
              }
              reorderable={reorderable()}
              playable={player.canStart(row.reference) && !player.busy()}
              drag={drag}
              onGrip={(button) => {
                grips.set(row.index, button);
                return () => {
                  if (grips.get(row.index) === button) grips.delete(row.index);
                };
              }}
              onPlay={() => void player.playQueueOccurrence(row.index)}
              words={{
                get synced() {
                  return lyrics.synced(row.reference);
                },
                get available() {
                  return lyrics.available(row.reference) === true;
                },
                get busy() {
                  return lyrics.trackBusy(row.reference);
                },
                get disabled() {
                  return (
                    (lyrics.busy() && !lyrics.trackBusy(row.reference)) ||
                    !lyrics.eligible(row.reference)
                  );
                },
                get versions() {
                  return lyrics.versions(row.reference);
                },
                onChoose: (candidate) => void lyrics.acquire(row.reference, candidate),
                onAction: () => {
                  if (lyrics.trackBusy(row.reference)) return lyrics.cancel();
                  return lyrics.acquire(row.reference);
                },
              }}
              removeDisabled={
                player.busy() ||
                player.state().device === "@hqplayer" ||
                protectedOccurrence(row.index)
              }
              removeReason={
                player.state().device === "@hqplayer"
                  ? t("Le retrait de piste HQPlayer n’est pas pris en charge.")
                  : protectedOccurrence(row.index)
                    ? t("Cette piste participe au fondu en cours. Réessayez à la fin du fondu.")
                    : undefined
              }
              onRemove={() => {
                void player.removeOccurrence(row.index).then((removed) => {
                  if (removed && !disposed) drag.cancel();
                });
              }}
            />
          )}
        </For>
      </ol>
      <Show when={matched().length > visible()}>
        <button onClick={() => setVisible(visible() + 100)}>{t("Afficher davantage")}</button>
      </Show>
    </PlaybackQueueView>
  );
}
