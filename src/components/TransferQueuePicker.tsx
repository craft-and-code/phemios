import { For, Show, createMemo } from "solid-js";
import { cdReference } from "../cd/model";
import { t } from "../i18n";
import type { PlayableSelection } from "../library/playback-selection";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";

/** Capture the current ordered music selection through the existing transfer admission. */
export function TransferQueuePicker(props: {
  queue: readonly PlayableSelection[];
  canCopy: (reference: string) => boolean;
  disabled: boolean;
  error: string;
  onAdd: (rows: readonly PlayableSelection[]) => void;
}) {
  const entries = createMemo(() =>
    props.queue.flatMap((row) => {
      const radio = !!row.radio || row.reference.startsWith("radio:");
      if (
        !radio &&
        (!row.reference.startsWith("track:") ||
          cdReference(row.reference) ||
          !props.canCopy(row.reference))
      ) {
        return [];
      }
      return [{ row, radio }];
    }),
  );
  const tracks = createMemo(() =>
    entries()
      .filter((entry) => !entry.radio)
      .map((entry) => entry.row),
  );
  return (
    <>
      <Feedback error persistent message={props.error} />
      <div class="queue-add-results">
        <Show
          when={entries().length}
          fallback={<p class="muted">{t("Aucune piste copiable dans la liste de lecture.")}</p>}
        >
          <ol class="transfer-queue-tracks">
            <For each={entries()}>
              {(entry) => (
                <li classList={{ "transfer-queue-radio": entry.radio }}>
                  <strong>{entry.row.title}</strong>
                  <small>{entry.radio ? t("Radio · non copiable") : entry.row.artist}</small>
                </li>
              )}
            </For>
          </ol>
        </Show>
      </div>
      <div class="queue-add-footer transfer-queue-footer">
        <small class="muted">
          <Show when={tracks().length < props.queue.length}>
            {t("Certaines entrées de la liste ne peuvent pas être copiées.")}
          </Show>
        </small>
        <ActionButton
          type="button"
          icon="plus"
          disabled={props.disabled || !tracks().length}
          onClick={() => props.onAdd(tracks())}
        >
          {t("Ajouter les pistes de la liste")}
        </ActionButton>
      </div>
    </>
  );
}
