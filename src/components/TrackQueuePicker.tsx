import { For, Show, createMemo, type JSX } from "solid-js";
import { cdReference } from "../cd/model";
import { t } from "../i18n";
import type { PlayableSelection } from "../library/playback-selection";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { LibraryPickerRow } from "./LibraryPickerRow";

/** Preview the current queue and select the catalogue tracks admitted by the caller. */
export function TrackQueuePicker(props: {
  queue: readonly PlayableSelection[];
  canSelect: (reference: string) => boolean;
  disabled: boolean;
  error: string;
  search?: boolean;
  videos?: boolean | undefined;
  artwork?: (row: PlayableSelection) => JSX.Element;
  onAdd: (rows: readonly PlayableSelection[]) => void;
}) {
  const entries = createMemo(() =>
    props.queue.flatMap((row) => {
      const radio = !!row.radio || row.reference.startsWith("radio:");
      if (
        !radio &&
        ((!row.reference.startsWith("track:") && !(props.videos && row.video)) ||
          cdReference(row.reference) ||
          !props.canSelect(row.reference))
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
          fallback={
            <p class="muted">
              {t(
                props.search
                  ? "Aucune piste de cette bibliothèque dans la liste de lecture."
                  : "Aucune piste copiable dans la liste de lecture.",
              )}
            </p>
          }
        >
          <ol class="transfer-queue-tracks" role="list">
            <For each={entries()}>
              {(entry, index) => (
                <li classList={{ "transfer-queue-radio": entry.radio }}>
                  <LibraryPickerRow
                    title={entry.row.title}
                    detail={
                      entry.radio
                        ? t(
                            props.search
                              ? "Radio · hors recherche musicale"
                              : "Radio · non copiable",
                          )
                        : entry.row.artist
                    }
                    artwork={props.artwork?.(entry.row)}
                    icon={entry.radio ? "radio" : "disc"}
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
          <Show when={tracks().length < props.queue.length}>
            {t(
              props.search
                ? "Seules les pistes de cette bibliothèque seront ajoutées à la sélection."
                : "Certaines entrées de la liste ne peuvent pas être copiées.",
            )}
          </Show>
        </small>
        <ActionButton
          type="button"
          icon="plus"
          disabled={props.disabled || !tracks().length}
          onClick={() => props.onAdd(tracks())}
        >
          {t(
            props.search ? "Sélectionner les pistes de la liste" : "Ajouter les pistes de la liste",
          )}
        </ActionButton>
      </div>
    </>
  );
}
