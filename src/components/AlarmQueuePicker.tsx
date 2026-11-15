import { createMemo, For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { captureAlarmQueue, MAX_ALARM_QUEUE } from "../library/alarm-queue";
import type { PlayableSelection } from "../library/playback-selection";
import type { QueueSearchItem } from "../library/queue-search";
import type { SourceId } from "../library/sources";
import { ActionButton } from "./ActionButton";
import { LibraryPickerRow } from "./LibraryPickerRow";

/** Preview the current file and radio order before explicitly saving it in a wake-up. */
export function AlarmQueuePicker(props: {
  queue: readonly PlayableSelection[];
  source: SourceId;
  disabled: boolean;
  artwork?: (row: PlayableSelection) => JSX.Element;
  onSelect: (selection: QueueSearchItem) => void;
}) {
  const queueSelection = createMemo(() => {
    const source = props.source,
      rows = props.queue;
    if (!rows.length) return { reason: t("La liste de lecture est vide.") };
    if (rows.length > MAX_ALARM_QUEUE)
      return {
        reason: t(
          "Un réveil accepte au maximum {0} entrées de la liste de lecture.",
          MAX_ALARM_QUEUE,
        ),
      };
    try {
      const alarmQueue = captureAlarmQueue(rows, source);
      return {
        item: {
          key: "alarm-queue",
          source: source,
          title: t("Liste de lecture · {0} entrée(s)", rows.length),
          detail: "",
          alarmQueue,
        } satisfies QueueSearchItem,
      };
    } catch (error) {
      return { reason: error instanceof Error ? error.message : String(error) };
    }
  });
  return (
    <>
      <div class="queue-add-results">
        <Show when={props.queue.length} fallback={<p class="muted">{queueSelection().reason}</p>}>
          <ol class="transfer-queue-tracks" role="list">
            <For each={props.queue}>
              {(row, index) => (
                <li>
                  <LibraryPickerRow
                    title={row.title}
                    detail={row.radio ? t("Radio en direct") : row.artist}
                    artwork={props.artwork?.(row)}
                    icon={row.radio ? "radio" : "disc"}
                    action={<small class="queue-track-position">{index() + 1}</small>}
                  />
                </li>
              )}
            </For>
          </ol>
        </Show>
      </div>
      <div class="queue-add-footer transfer-queue-footer">
        <small class="muted">
          {queueSelection().reason || t("L’ordre actuel de la liste sera conservé dans le réveil.")}
        </small>
        <ActionButton
          type="button"
          icon="plus"
          disabled={props.disabled || !queueSelection().item}
          onClick={() => {
            const item = queueSelection().item;
            if (item && !props.disabled) props.onSelect(item);
          }}
        >
          {t("Utiliser la liste de lecture")}
        </ActionButton>
      </div>
    </>
  );
}
