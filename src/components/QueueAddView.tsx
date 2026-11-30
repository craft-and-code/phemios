import { createPickerAdditions } from "./picker-additions";
import { SearchInput } from "./SearchField";
import { Pagination } from "./Pagination";
import { LibraryPickerRow } from "./LibraryPickerRow";
import {
  For,
  Show,
  onMount,
  on,
  onCleanup,
  createEffect,
  createSignal,
  createMemo,
  type JSX,
} from "solid-js";
import { t } from "../i18n";
import {
  queueCategoryLabels,
  type QueueCategory,
  type QueueSearchItem,
} from "../library/queue-search";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { RefreshButton } from "./RefreshButton";
/** Compact queue composer presentation; admission and authenticated reads belong to its controller. */
export function QueueAddView(props: {
  identity?: unknown;
  title?: string | undefined;
  footer?: string | undefined;
  actionLabel?: ((row: QueueSearchItem) => string) | undefined;
  category: QueueCategory;
  categories?: readonly QueueCategory[];
  query: string;
  rows: readonly QueueSearchItem[];
  loading: boolean;
  /** Transport may still be pending after the visible read has been cancelled. */
  readPending?: boolean;
  pending: string;
  added: string;
  isAdded?: (row: QueueSearchItem) => boolean;
  error: string;
  more: boolean;
  offset: number;
  origins: boolean;
  image?: (row: QueueSearchItem) => string | undefined;
  artwork?: ((row: QueueSearchItem) => JSX.Element) | undefined;
  disabled: (row: QueueSearchItem) => string;
  onQuery: (value: string) => void;
  onSearch?: (() => void) | undefined;
  onCategory: (value: QueueCategory) => void;
  onRadios?: (() => void) | undefined;
  radiosSelected?: boolean;
  radioContent?: JSX.Element;
  extraCategory?: {
    label: string;
    selected: boolean;
    onSelect: () => void;
    content: JSX.Element;
  };

  onAdd: (row: QueueSearchItem) => void;
  onOffset: (offset: number) => void;
  onClose?: (() => void) | undefined;
  onRefresh: () => void;
  onCancel: () => void;
}) {
  const completed = createPickerAdditions();
  createEffect(
    on(
      () => props.identity,
      () => completed.clear(),
    ),
  );
  createEffect(
    on(
      () => props.added,
      (key) => {
        if (key) completed.record(key);
      },
    ),
  );
  const isAdded = (row: QueueSearchItem) => props.isAdded?.(row) ?? completed.includes(row.key);
  const alternate = () => props.radiosSelected || props.extraCategory?.selected;
  let input: HTMLInputElement | undefined;
  let tabs: HTMLDivElement | undefined;
  let frame = 0;
  const [indicator, setIndicator] = createSignal({ left: 0, width: 0 });
  const measure = () => {
    const selected = tabs?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!tabs || !selected) return;
    if (selected.offsetLeft < tabs.scrollLeft) tabs.scrollLeft = selected.offsetLeft;
    else if (selected.offsetLeft + selected.offsetWidth > tabs.scrollLeft + tabs.clientWidth)
      tabs.scrollLeft = selected.offsetLeft + selected.offsetWidth - tabs.clientWidth;
    setIndicator({ left: selected.offsetLeft, width: selected.offsetWidth });
  };
  createEffect(() => {
    void props.category;
    void alternate();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  });
  onMount(() => {
    const observer = new ResizeObserver(measure);
    if (tabs) {
      observer.observe(tabs);
      tabs.querySelectorAll("button").forEach((button) => observer.observe(button));
    }
    measure();
    onCleanup(() => observer.disconnect());
  });
  onCleanup(() => cancelAnimationFrame(frame));
  onMount(() => input?.focus());
  const categories = () =>
    (Object.entries(queueCategoryLabels) as [QueueCategory, string][]).filter(
      ([key]) => !props.categories || props.categories.includes(key),
    );
  return (
    <section class="queue-add-panel" aria-label={props.title ?? t("Ajouter à la suite")}>
      <div class="queue-add-heading">
        <h3>{props.title ?? t("Ajouter à la suite")}</h3>
        <Show when={props.onClose}>
          <button
            type="button"
            class="icon-button quiet icon-close"
            aria-label={t("Fermer la recherche")}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </Show>
      </div>
      <Show when={!alternate()}>
        <SearchInput
          ref={(element) => {
            input = element;
          }}

          maxlength="512"
          aria-label={t("Rechercher dans la bibliothèque")}
          placeholder={t("Rechercher dans la bibliothèque…")}
          value={props.query}
          onInput={(e) => props.onQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (!e.isComposing && e.keyCode !== 229) props.onSearch?.();
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              props.onClose?.();
            }
          }}
        />
      </Show>
      <div
        ref={(element) => {
          tabs = element;
        }}
        class="queue-add-categories"
        aria-label={t("Type de contenu")}
      >
        <span
          class="queue-category-indicator"
          aria-hidden="true"
          style={{
            width: `${indicator().width}px`,
            transform: `translateX(${indicator().left}px)`,
          }}
        />
        <For each={categories()}>
          {([key, label]) => (
            <button
              type="button"
              aria-pressed={!alternate() && props.category === key}
              onClick={() => props.onCategory(key)}
            >
              {t(label)}
            </button>
          )}
        </For>
        <Show when={props.onRadios}>
          <button type="button" aria-pressed={!!props.radiosSelected} onClick={props.onRadios}>
            {t("Radios")}
          </button>
        </Show>
        <Show when={props.extraCategory}>
          {(extra) => (
            <button type="button" aria-pressed={extra().selected} onClick={extra().onSelect}>
              {extra().label}
            </button>
          )}
        </Show>
      </div>
      <Show
        when={alternate()}
        fallback={
          <>
            <Show when={props.error}>
              <Feedback message={props.error} error />
            </Show>
            <div class="queue-add-results" aria-busy={props.loading}>
              <Show when={props.loading}>
                <div class="queue-add-loading">
                  <span class="spinner" role="status" aria-label={t("Chargement")} />
                </div>
              </Show>
              <Show when={!props.loading}>
                <For each={props.rows}>
                  {(row) => {
                    const reason = createMemo(() => props.disabled(row));
                    return (
                      <LibraryPickerRow
                        disabled={isAdded(row) || !!reason()}
                        title={row.title}
                        image={props.image?.(row)}
                        artwork={props.artwork?.(row)}
                        icon={
                          row.playlist
                            ? "playlist"
                            : row.collection
                              ? "library"
                              : row.reference?.startsWith("artist:")
                                ? "users"
                                : "disc"
                        }
                        detailTitle={row.detail}
                        detail={
                          <>
                            <Show when={props.category === "all" && row.category}>
                              {t(queueCategoryLabels[row.category!])}
                              {" · "}
                            </Show>
                            {row.detail}
                            <Show when={props.origins}>
                              {" · "}
                              {row.source === "local" ? t("Local") : t("Serveur")}
                            </Show>
                          </>
                        }
                        reason={!props.pending ? reason() : ""}
                        action={
                          <button
                            type="button"
                            class="icon-button quiet"
                            classList={{ "download-complete": props.added === row.key }}
                            disabled={!!props.pending || !!reason() || isAdded(row)}
                            title={
                              reason() ||
                              (props.actionLabel?.(row) ?? t("Ajouter {0} à la suite", row.title))
                            }
                            aria-label={
                              props.actionLabel?.(row) ?? t("Ajouter {0} à la suite", row.title)
                            }
                            aria-busy={props.pending === row.key}
                            onClick={() => {
                              if (!props.pending && !reason() && !isAdded(row)) props.onAdd(row);
                            }}
                          >
                            <Show when={props.pending === row.key} fallback={<Icon name="plus" />}>
                              <span class="spinner" />
                            </Show>
                          </button>
                        }
                      />
                    );
                  }}
                </For>
                <Show when={!props.rows.length && !props.error}>
                  <p class="muted queue-add-empty">{t("Aucun résultat dans cette sélection.")}</p>
                </Show>
              </Show>
            </div>
            <div class="queue-add-footer">
              <small class="muted">{props.footer ?? t("Ajout à la fin de la liste")}</small>
              <div>
                <Show when={props.offset > 0 || props.more}>
                  <Pagination
                    compact
                    offset={props.offset}
                    size={50}
                    count={props.rows.length}
                    more={props.more}
                    busy={props.loading}
                    onOffset={props.onOffset}
                  />
                </Show>
                <Show when={props.error}>
                  <RefreshButton
                    identity={props.identity}
                    busy={props.loading}
                    pending={!!props.readPending}
                    onRefresh={props.onRefresh}
                    onCancel={props.onCancel}
                  />
                </Show>
              </div>
            </div>
          </>
        }
      >
        <Show when={props.extraCategory?.selected} fallback={props.radioContent}>
          {props.extraCategory?.content}
        </Show>
      </Show>
    </section>
  );
}
