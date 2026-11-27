import { trackDuration } from "../library/detail-format";
import { PlayingBarsView } from "./PlayingBarsView";
import { children, Show, onCleanup, type JSX } from "solid-js";
import { t } from "../i18n";
import type { PlayableSelection } from "../library/playback-selection";
import type { QueueDrag } from "./queue-drag";
import { Icon } from "./Icon";
import { QueueRemoveButton } from "./QueueRemoveButton";
import type { LyricsVersion } from "../library/lyrics-versions";
import { QueueTrackLeading } from "./QueueTrackLeading";
/** Queue occurrence presentation keeps remove, lyric acquisition and transport independent. */
export function QueueTrackRow(props: {
  row: PlayableSelection & { index: number };
  durationMs?: number | null | undefined;
  position: number;
  total: number;
  standalone?: boolean | undefined;
  /** Resident decorative artwork is supplied by the standalone editor only. */
  cover?: JSX.Element;
  status?: "playing" | "paused" | "connecting" | undefined;
  /** Measured output level for the selected occurrence only. */
  level?: number;
  reorderable: boolean;
  playable: boolean;
  drag: QueueDrag;
  onGrip: (button: HTMLButtonElement) => () => void;
  onPlay: () => void;
  removeDisabled: boolean;
  removeReason?: string | undefined;
  onRemove: () => void;
  words: {
    synced?: boolean | undefined;
    available: boolean;
    busy: boolean;
    disabled: boolean;
    versions?: readonly LyricsVersion[] | undefined;
    onChoose?: (candidate: number) => void;
    onAction: () => void | Promise<void>;
  };
}) {
  // JSX-valued props are getters; resolve once so layout probes do not mount hidden artwork copies.
  const cover = children(() => props.cover);
  const description = () =>
    props.row.radio
      ? t("Radio en direct")
      : [props.row.video ? t("Vidéo") : undefined, props.row.artist, props.row.album?.title]
          .filter(Boolean)
          .join(" · ");
  const duration = () => {
    const ms = props.durationMs ?? props.row.durationMs ?? props.row.video?.item.duration_ms;
    return !props.row.radio && typeof ms === "number" && Number.isFinite(ms) && ms > 0
      ? trackDuration(ms)
      : "";
  };
  const activity = () => (
    <span class="queue-track-state" onClick={(event) => event.stopPropagation()}>
      <Show when={props.status}>
        <PlayingBarsView
          reference={props.row.reference}
          playing={props.status === "playing"}
          level={props.level ?? 0}
        />
      </Show>
    </span>
  );
  return (
    <li
      data-queue-index={props.row.index}
      classList={{
        current: !!props.status,
        "queue-row-with-cover": !!cover(),
        "queue-drop-target": !!props.drag.edge(props.row.index),
        "queue-drop-before": props.drag.edge(props.row.index) === "before",
        "queue-drop-after": props.drag.edge(props.row.index) === "after",
        "queue-drag-source": props.drag.dragged() === props.row.index,
      }}
      draggable={props.reorderable}
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          !event.target.closest("button, .queue-track-leading, .queue-lyrics-track") &&
          props.playable
        )
          props.onPlay();
      }}
      onDragStart={(event) => props.drag.nativeStart(event, props.row.index)}
      onDragOver={(event) => props.drag.nativeOver(event, props.row.index)}
      onDragEnd={props.drag.cancel}
      onDrop={(event) => props.drag.nativeDrop(event, props.row.index)}
    >
      <button
        class="queue-grip icon-button quiet"
        draggable={false}
        ref={(button) => onCleanup(props.onGrip(button))}
        disabled={!props.reorderable}
        aria-label={t("Déplacer {0}", props.row.title)}
        title={t("Glisser pour déplacer · flèches haut/bas au clavier")}
        onPointerDown={(event) => props.drag.pointerDown(event, props.row.index)}
        onPointerMove={props.drag.pointerMove}
        onPointerUp={props.drag.pointerUp}
        onPointerCancel={props.drag.cancel}
        onLostPointerCapture={props.drag.cancel}
        onKeyDown={(event) => props.drag.key(event, props.row.index)}
      >
        <Icon name="grip" />
      </button>
      <QueueTrackLeading
        identity={props.row.reference}
        position={props.position}
        total={props.total}
        video={!!props.row.video}
        radio={!!props.row.radio}
        {...props.words}
      />
      <div class="queue-track-controls" classList={{ "queue-remove-column": props.standalone }}>
        <QueueRemoveButton
          title={props.row.title}
          disabled={props.removeDisabled}
          reason={props.removeReason}
          onRemove={props.onRemove}
        />
        <Show when={props.standalone && props.status}>{activity()}</Show>
      </div>
      <Show when={cover()}>
        <div class="queue-track-cover" aria-hidden="true">
          {cover()}
        </div>
      </Show>
      <button class="queue-track" disabled={!props.playable} onClick={props.onPlay}>
        <span class="queue-track-description">
          <span class="queue-track-title">
            <strong>{props.row.title}</strong>
            <Show when={duration()}>
              {(value) => <small class="queue-track-duration">{value()}</small>}
            </Show>
          </span>
          <Show when={description()}>{(value) => <small>{value()}</small>}</Show>
        </span>
        <Show when={!props.standalone}>{activity()}</Show>
      </button>
    </li>
  );
}
