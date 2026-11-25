import { IconButton } from "../../packages/ui/IconButton";
import { For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { NoteEditor } from "./NoteEditor";

/** Read mode only shows saved content; the pencil stays available for the empty state. */
export function AnnotationText(props: {
  tags: readonly string[];
  note: string;
  editing: boolean;
  disabled: boolean;
  onEdit?: (() => void) | undefined;
  actions?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <>
      <div class="section-heading annotation-text-heading">
        <h3>{t("Étiquettes et notes personnelles")}</h3>
        <Show when={!props.editing && props.onEdit}>
          <IconButton
            icon={<Icon name="edit" />}
            class="icon-button quiet"
            disabled={props.disabled}
            label={t("Modifier les étiquettes et notes")}
            title={t("Modifier les étiquettes et notes")}
            onClick={props.onEdit}
          />
        </Show>
        {props.actions}
      </div>
      <Show
        when={props.editing}
        fallback={
          <Show when={props.tags.length || props.note.trim()}>
            <div class="annotation-reading">
              <Show when={props.tags.length}>
                <div class="tag-pills" role="group" aria-label={t("Étiquettes enregistrées")}>
                  <For each={props.tags}>{(tag) => <span class="tag-pill">{tag}</span>}</For>
                </div>
              </Show>
              <Show when={props.note.trim()}>
                <NoteEditor
                  value={props.note}
                  disabled
                  viewOnly
                  onChange={() => {}}
                  onUnavailable={() => {}}
                  onRead={() => {}}
                />
              </Show>
            </div>
          </Show>
        }
      >
        {props.children}
      </Show>
    </>
  );
}
