import { For, Show, type JSX } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import { CollectionCardView } from "./CollectionCardView";
import type { FavouriteCollection } from "../library/collection-card-actions";
import { CollectionTitle } from "./CollectionTitle";
import { EmptyState } from "./EmptyState";
import { Feedback } from "./Feedback";

/** Artwork and actions are shared between mixed favourites and the Collections filter. */
export interface FavouriteCollectionCards {
  rows: readonly FavouriteCollection[];
  supported: boolean;
  error?: string | undefined;
  retry?: (() => void) | undefined;
  artwork: (reference: string) => JSX.Element;
  onOpen: (id: string) => void;
  coverActions: (row: FavouriteCollection) => JSX.Element;
}

export function FavouriteCollectionCard(props: {
  row: FavouriteCollection;
  cards: FavouriteCollectionCards;
  showKind?: boolean;
}) {
  return (
    <CollectionCardView
      name={props.row.name}
      reference={props.row.id}
      covers={props.row.covers}
      renderCover={props.cards.artwork}
      title={
        <CollectionTitle name={props.row.name}>
          <Show when={props.showKind}>
            <small class="card-rating personal-entity-kind">{t("Collection")}</small>
          </Show>
        </CollectionTitle>
      }
      onOpen={() => props.cards.onOpen(props.row.id)}
      coverActions={props.cards.coverActions(props.row)}
    />
  );
}

export function FavouriteCollectionFeedback(props: { cards: FavouriteCollectionCards }) {
  return (
    <>
      <Show when={props.cards.error}>
        {(message) => <Feedback error persistent message={message()} />}
      </Show>
      <Show when={props.cards.retry}>
        {(retry) => <Button onClick={retry()}>{t("Réessayer")}</Button>}
      </Show>
    </>
  );
}

export function FavouriteCollectionResults(props: {
  cards: FavouriteCollectionCards;
  heading: boolean;
}) {
  return (
    <section class="rated-section" aria-label={t("Collections")}>
      <Show when={props.heading}>
        <h2>{t("Collections")}</h2>
      </Show>
      <FavouriteCollectionFeedback cards={props.cards} />
      <Show
        when={props.cards.rows.length}
        fallback={
          !props.cards.error && (
            <EmptyState icon="heart">
              {props.cards.supported
                ? t("Aucune collection favorite dans cette sélection.")
                : t("Mettez à jour Aède pour les actions sur les collections.")}
            </EmptyState>
          )
        }
      >
        <div class="album-grid">
          <For each={props.cards.rows}>
            {(row) => <FavouriteCollectionCard cards={props.cards} row={row} />}
          </For>
        </div>
      </Show>
    </section>
  );
}
