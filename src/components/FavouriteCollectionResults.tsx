import { For, Show, type JSX } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import { CollectionCardView } from "./CollectionCardView";
import type { FavouriteCollection } from "../library/collection-card-actions";
import { CollectionTitle } from "./CollectionTitle";
import { EmptyState } from "./EmptyState";
import { Feedback } from "./Feedback";

/** The same collection mosaics are available in All and in the Collections filter. */
export function FavouriteCollectionResults(props: {
  rows: readonly FavouriteCollection[];
  heading: boolean;
  supported: boolean;
  error?: string | undefined;
  retry?: (() => void) | undefined;
  artwork: (reference: string) => JSX.Element;
  onOpen: (id: string) => void;
  coverActions: (row: FavouriteCollection) => JSX.Element;
}) {
  return (
    <section class="rated-section" aria-label={t("Collections")}>
      <Show when={props.heading}>
        <h2>{t("Collections")}</h2>
      </Show>
      <Show when={props.error}>
        {(message) => <Feedback error persistent message={message()} />}
      </Show>
      <Show when={props.retry}>
        {(retry) => <Button onClick={retry()}>{t("Réessayer")}</Button>}
      </Show>
      <Show
        when={props.rows.length}
        fallback={
          !props.error && (
            <EmptyState icon="heart">
              {props.supported
                ? t("Aucune collection favorite dans cette sélection.")
                : t("Mettez à jour Aède pour les actions sur les collections.")}
            </EmptyState>
          )
        }
      >
        <div class="album-grid">
          <For each={props.rows}>
            {(row) => (
              <CollectionCardView
                name={row.name}
                covers={row.covers}
                renderCover={props.artwork}
                title={<CollectionTitle name={row.name} />}
                onOpen={() => props.onOpen(row.id)}
                coverActions={props.coverActions(row)}
              />
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}
