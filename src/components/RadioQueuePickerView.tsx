import { createPickerAdditions } from "./picker-additions";
import { For, Show, onMount, createEffect, on } from "solid-js";
import { StationLogo } from "./StationLogo";
import { SearchField } from "./SearchField";
import { Icon } from "./Icon";
import { EmptyState } from "./EmptyState";
import { QueueAppendView } from "./QueueAppendView";
import { Pagination } from "./Pagination";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import type { Station } from "../radio/directory";
/** Shared radio rows retain a separate scroll gutter in the queue composer. */
export function RadioQueuePickerView(props: {
  embedded?: boolean;
  scope: object | undefined;
  disabled: boolean;
  isAdded?: ((station: Station) => boolean) | undefined;
  onAppend: (station: Station) => Promise<number>;
  onClose?: (() => void) | undefined;
  query: string;
  onQuery: (value: string) => void;
  onSearch: () => void;
  loading: boolean;
  favourites?: boolean;
  favouritesLoading?: boolean;
  error: string;
  result: { stations: Station[]; more: boolean } | undefined;
  offset: number;
  onOffset: (value: number) => void;
  loadLogo?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
}) {
  const completed = createPickerAdditions();
  createEffect(
    on(
      () => props.scope,
      () => completed.clear(),
    ),
  );
  const isAdded = (station: Station) =>
    props.isAdded?.(station) ?? completed.includes(station.uuid);
  let input: HTMLInputElement | undefined;
  onMount(() => input?.focus({ preventScroll: true }));
  return (
    <section
      class={props.embedded ? "radio-queue-picker" : "queue-add-panel radio-queue-picker"}
      aria-label={t("Ajouter une radio à la liste de lecture")}
    >
      <Show when={!props.embedded}>
        <div class="queue-add-heading">
          <h3>{t("Ajouter une radio à la liste de lecture")}</h3>
          <Show when={props.onClose}>
            <button
              class="icon-button quiet"
              type="button"
              aria-label={t("Fermer")}
              onClick={props.onClose}
            >
              <Icon name="close" />
            </button>
          </Show>
        </div>
      </Show>
      <SearchField
        ref={(element) => {
          input = element;
        }}
        aria-label={t("Rechercher une radio")}
        value={props.query}
        onInput={(event) => props.onQuery(event.currentTarget.value)}
        onSearchSubmit={(event) => {
          event.preventDefault();
          if (!props.loading) props.onSearch();
        }}
        submit={{ busy: props.loading }}
      />
      <Feedback error persistent message={props.error} />
      <div class="queue-add-results" aria-busy={props.loading || props.favouritesLoading}>
        <Show when={props.favouritesLoading}>
          <div class="queue-add-loading">
            <span class="spinner" aria-hidden="true" />
          </div>
        </Show>
        <Show
          when={
            props.result &&
            !props.result.stations.length &&
            !props.favouritesLoading &&
            !props.error
          }
        >
          <EmptyState icon="radio">
            {props.favourites ? t("Aucune radio favorite") : t("Aucun résultat")}
          </EmptyState>
        </Show>
        <For each={props.result?.stations ?? []}>
          {(station) => (
            <div class="radio-queue-picker-row" aria-disabled={isAdded(station) || undefined}>
              <StationLogo uuid={station.uuid} image={station.image} load={props.loadLogo} />
              <span>
                <strong>{station.name}</strong>
                <small>
                  {station.country} · {station.tags}
                </small>
              </span>
              <QueueAppendView
                reference={station.uuid}
                title={station.name}
                scope={props.scope}
                keepPlus
                disabled={props.disabled || isAdded(station)}
                onAdded={() => completed.record(station.uuid)}
                onAppend={() => props.onAppend(station)}
              />
            </div>
          )}
        </For>
      </div>
      <Show when={props.offset > 0 || props.result?.more}>
        <Pagination
          offset={props.offset}
          size={50}
          count={props.result?.stations.length ?? 0}
          total={props.offset + (props.result?.stations.length ?? 0) + (props.result?.more ? 1 : 0)}
          busy={props.loading}
          onOffset={props.onOffset}
        />
      </Show>
    </section>
  );
}
