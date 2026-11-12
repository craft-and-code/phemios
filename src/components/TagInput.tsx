import { normalizeName } from "../library/filtering";
import { t } from "../i18n";
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  For,
  on,
  onMount,
  Show,
} from "solid-js";
import { commitTags, commitTagSuggestion, tagSuggestions } from "../library/tags";
import { Icon } from "./Icon";
/** Token editor with a current-owner saved vocabulary and a readable pending fragment on save. */
export function TagInput(props: {
  value: readonly string[];
  vocabulary: readonly string[];
  disabled: boolean;
  resetKey: string;
  deferredSave?: boolean;
  onChange: (tags: string[]) => void;
  autofocus?: boolean;
  onEntered?: (tags: string[]) => void;
  onPending: (pending: boolean) => void;
  onRead: (read: () => string[]) => void;
}) {
  let input: HTMLInputElement | undefined;
  const id = createUniqueId(),
    [draft, setDraft] = createSignal(""),
    [open, setOpen] = createSignal(false),
    [active, setActive] = createSignal(-1);
  const suggestions = createMemo(() => tagSuggestions(props.vocabulary, draft(), props.value));
  const fragment = (value: string) => {
    setDraft(value);
    props.onPending(!!value.trim());
    setActive(-1);
  };
  const commit = (suggestion?: string) => {
    const entered =
      suggestion === undefined
        ? commitTags([], draft())
        : commitTagSuggestion([], draft(), suggestion);
    const tags = commitTags([...props.value, ...entered], "");
    props.onEntered?.(entered);
    props.onChange(tags);
    fragment("");
    setOpen(false);
    return tags;
  };
  createEffect(
    on(
      () => props.resetKey,
      () => {
        fragment("");
        setOpen(false);
      },
    ),
  );
  onMount(() => {
    props.onRead(() => commitTags(props.value, draft()));
    if (props.autofocus) input?.focus();
  });
  return (
    <div class="tag-editor">
      <label for={id}>{t("Étiquettes")}</label>
      <div class="tag-field" classList={{ disabled: props.disabled }}>
        <input
          ref={(element) => {
            input = element;
          }}
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open() && !!suggestions().length}
          aria-controls={`${id}-suggestions`}
          aria-activedescendant={
            active() >= 0 && active() < suggestions().length
              ? `${id}-option-${active()}`
              : undefined
          }
          disabled={props.disabled}
          value={draft()}
          placeholder={t("Ajouter une étiquette…")}
          autocomplete="off"
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onInput={(event) => {
            fragment(event.currentTarget.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              commit(active() >= 0 ? suggestions()[active()] : undefined);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActive((value) =>
                suggestions().length
                  ? (value + (event.key === "ArrowDown" ? 1 : -1) + suggestions().length) %
                    suggestions().length
                  : -1,
              );
            } else if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              setActive(-1);
            }
          }}
        />
      </div>
      <Show when={open() && suggestions().length}>
        <ul
          id={`${id}-suggestions`}
          class="tag-suggestions"
          role="listbox"
          aria-label={t("Étiquettes enregistrées proposées")}
        >
          <For each={suggestions()}>
            {(tag, index) => (
              <li
                id={`${id}-option-${index()}`}
                role="option"
                aria-selected={active() === index()}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => commit(tag)}
              >
                {tag}
              </li>
            )}
          </For>
        </ul>
      </Show>
      <div class="tag-pills" aria-label={t("Étiquettes validées")}>
        <For each={props.value}>
          {(tag, index) => (
            <span class="tag-pill">
              {tag}
              <button
                class="tag-remove"
                disabled={props.disabled}
                aria-label={t("Retirer l’étiquette {0}", tag)}
                onClick={() => props.onChange(props.value.filter((_, i) => i !== index()))}
              >
                <Icon name="close" />
              </button>
            </span>
          )}
        </For>
      </div>
      <Show when={props.vocabulary.length}>
        <div class="tag-quick-picks" role="group" aria-label={t("Accès rapide aux étiquettes")}>
          <For each={props.vocabulary.slice(0, 10)}>
            {(tag) => {
              const selected = () =>
                props.value.some((value) => normalizeName(value) === normalizeName(tag));
              return (
                <button
                  type="button"
                  class="tag-quick-choice"
                  aria-pressed={selected()}
                  disabled={props.disabled || selected()}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (props.disabled || selected()) return;
                    props.onEntered?.([tag]);
                    props.onChange(commitTags([...props.value, tag], ""));
                    setActive(-1);
                    input?.focus();
                  }}
                >
                  {tag}
                </button>
              );
            }}
          </For>
        </div>
      </Show>
      <small>
        {props.deferredSave
          ? t(
              "Validez avec Entrée. Séparez plusieurs étiquettes par des virgules. Les étiquettes sont enregistrées avec les notes.",
            )
          : t(
              "Validez avec Entrée. Séparez plusieurs étiquettes par des virgules. Les étiquettes validées sont enregistrées automatiquement.",
            )}
      </small>
    </div>
  );
}
