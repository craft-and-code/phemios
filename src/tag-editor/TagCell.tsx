import { Dynamic } from "solid-js/web";
import { SearchInput, SearchClearIcon } from "../../packages/ui/SearchInput";
import { t } from "../i18n";
import { createSignal, Show } from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { Icon } from "../components/Icon";
import { cellText, cellValues } from "./model";
/** Table cells admit a separate second selection click; standalone extended fields edit directly. */
export function TagCell(props: {
  id?: string;
  label: string;
  field: string;
  values: string[];
  original: string[];
  placeholder?: string | undefined;
  changed: boolean;
  disabled: boolean;
  onActivate?: (event: MouseEvent) => boolean;
  onChange: (values: string[]) => void;
  onRestore: () => void;
}) {
  const [editing, setEditing] = createSignal(false),
    [text, setText] = createSignal(""),
    [multiline, setMultiline] = createSignal(false);
  let initial = "",
    input: HTMLInputElement | HTMLTextAreaElement | undefined;
  const begin = () => {
    if (props.disabled) return;
    initial = cellText(props.field, props.values);
    setMultiline(props.field === "comment" || initial.includes("\n"));
    setText(initial);
    setEditing(true);
  };
  const commit = () => {
    if (!editing()) return;
    setEditing(false);
    if (!props.disabled && text() !== initial) props.onChange(cellValues(props.field, text()));
  };
  return (
    <div
      class="tag-cell"
      classList={{
        "tag-cell-changed": props.changed,
        "tag-cell-editing": editing(),
      }}
      onFocusOut={(event) => {
        if ((event.target as Element).matches(".tag-cell-value")) return;
        if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget as Node))
          commit();
      }}
    >
      <Show
        when={editing()}
        fallback={
          <button
            id={props.id}
            type="button"
            class="tag-cell-value"
            disabled={props.disabled}
            aria-label={props.label}
            title={
              props.changed
                ? t("Original : {0}", cellText(props.field, props.original) || "—")
                : t("Sélectionnez, puis cliquez à nouveau pour modifier · Entrée ou F2 au clavier")
            }
            onClick={(event) => {
              event.stopPropagation();
              if (
                props.onActivate
                  ? props.onActivate(event)
                  : !event.shiftKey && !event.ctrlKey && !event.metaKey
              )
                begin();
            }}
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === "F2") {
                e.preventDefault();
                begin();
              }
            }}
          >
            {cellText(props.field, props.values) || props.placeholder || "—"}
          </button>
        }
      >
        <Dynamic
          component={multiline() ? "textarea" : SearchInput}
          id={props.id}
          role="textbox"
          rows={props.field === "comment" ? 3 : 1}
          ref={(element: HTMLInputElement | HTMLTextAreaElement) => {
            input = element;
            queueMicrotask(() => {
              element.focus();
              element.select();
            });
          }}
          aria-label={t("Modifier {0}", props.label)}
          value={text()}
          disabled={props.disabled}
          onInput={(e: InputEvent & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) =>
            setText(e.currentTarget.value)
          }
          onClick={(event: MouseEvent) => event.stopPropagation()}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setEditing(false);
            } else if (e.key === "Enter" && (props.field !== "comment" || e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              commit();
            }
          }}
        />
      </Show>
      <span class="tag-cell-restore">
        <Show
          when={editing()}
          fallback={
            <Show when={props.changed}>
              <IconButton
                size="compact"
                label={t("Rétablir {0}", props.label)}
                icon={<Icon name="undo" />}
                disabled={props.disabled}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onRestore();
                }}
              />
            </Show>
          }
        >
          <Show when={text()}>
            <IconButton
              size="compact"
              class="tag-clear-button"
              label={t("Effacer {0}", props.label)}
              icon={<SearchClearIcon />}
              disabled={props.disabled}
              onPointerDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.stopPropagation();
                input?.focus();
                setText("");
              }}
            />
          </Show>
        </Show>
      </span>
    </div>
  );
}
