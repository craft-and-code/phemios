import { createMemo, For, Show, type JSX } from "solid-js";
import { PersonalItemCard, PersonalItemGrid } from "./PersonalItemGrid";
import {
  FavouriteCollectionCard,
  FavouriteCollectionFeedback,
  FavouriteCollectionResults,
  type FavouriteCollectionCards,
} from "./FavouriteCollectionResults";
import type { FavouriteCollection } from "../library/collection-card-actions";
import { createKeyedRows } from "../library/keyed-rows";
import { sortedPersonalRows, type PersonalSortMode } from "../library/personal-sort";
import { RatingSummary } from "./RatingSummary";
import { PageLoader } from "./PageLoader";
import { EmptyState } from "./EmptyState";
import { Feedback } from "./Feedback";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import type { PersonalKind, PersonalItem, PersonalSelectionMode } from "../library/personal-items";
/** Both personal views share group order, pending/error admission and paged-track placement. */
export interface PersonalResultsProps {
  mode: PersonalSelectionMode;
  kind: PersonalKind;
  albums: readonly PersonalItem[];
  tracks: readonly PersonalItem[];
  artists: readonly PersonalItem[];
  labels?: readonly PersonalItem[];
  catalogueActivity?: (group: "artists" | "albums" | "labels") => boolean;
  cataloguePending?: boolean;
  initialPending?: boolean;
  tracksPending: boolean;
  tracksError: string;
  onRetry: () => void;
  artwork: (item: PersonalItem) => JSX.Element;
  actions: (item: PersonalItem) => JSX.Element;
  details?: ((item: PersonalItem) => JSX.Element) | undefined;
  source?: (item: PersonalItem) => JSX.Element;
  collections?: FavouriteCollectionCards | undefined;
  grouped?: boolean;
  sort?: PersonalSortMode;
  reverse?: boolean;
  children?: JSX.Element;
}
/** Artists, albums, tracks and labels; unavailable track reads never hide accessible other groups. */
export function PersonalResults(props: PersonalResultsProps) {
  const favourite = () => props.mode === "favourites";
  // Stable group identities preserve existing cards and keyboard focus during track replies.
  const sections = [
    {
      kind: "artists" as const,
      get title() {
        return t("Artistes");
      },
      get items() {
        return props.artists;
      },
      get empty() {
        return favourite()
          ? t("Aucun artiste favori dans cette sélection.")
          : t("Aucun artiste noté dans cette sélection.");
      },
    },
    {
      kind: "albums" as const,
      get title() {
        return t("Albums");
      },
      get items() {
        return props.albums;
      },
      get empty() {
        return favourite()
          ? t("Aucun album favori dans cette sélection.")
          : t("Aucun album noté dans cette sélection.");
      },
    },
    {
      kind: "tracks" as const,
      get title() {
        return t("Pistes");
      },
      get items() {
        return props.tracks;
      },
      get empty() {
        return favourite()
          ? t("Aucune piste favorite dans cette sélection.")
          : t("Aucune piste notée dans cette sélection.");
      },
    },
    {
      kind: "labels" as const,
      get title() {
        return t("Labels");
      },
      get items() {
        return props.labels ?? [];
      },
      get empty() {
        return t("Aucun label dans cette sélection.");
      },
    },
  ];
  const trackActivity = () =>
    (props.tracksPending || !!props.tracksError) && (favourite() || props.tracks.length === 0);
  const activity = (kind: "albums" | "artists" | "tracks" | "labels") =>
    kind === "tracks" ? trackActivity() : props.catalogueActivity?.(kind);
  const trackFailure = (kind: PersonalKind) => kind === "tracks" && !!props.tracksError;
  const hasContent = (section: (typeof sections)[number]) =>
    (section.items.length > 0 &&
      (!activity(section.kind) || (mixed() && section.kind === "tracks"))) ||
    trackFailure(section.kind);
  const waiting = () =>
    props.initialPending ||
    ((props.cataloguePending ||
      ((props.kind === "all" || props.kind === "tracks") && props.tracksPending)) &&
      !props.collections &&
      !sections.some(
        (section) => (props.kind === "all" || props.kind === section.kind) && hasContent(section),
      ));
  const visibleSections = () =>
    sections.filter(
      (section) => props.kind === section.kind || (props.kind === "all" && hasContent(section)),
    );

  const mixed = () => props.kind === "all" && !props.grouped;
  const rating = () =>
    favourite()
      ? undefined
      : (item: PersonalItem) => <RatingSummary kind={item.kind} value={item.rating} />;
  const trackError = () => (
    <Show when={props.tracksError}>
      <Feedback error message={props.tracksError} durationMs={0} />
      <Button onClick={props.onRetry}>{t("Réessayer")}</Button>
    </Show>
  );
  type MixedItem =
    | PersonalItem
    | {
        kind: "collection";
        reference: string;
        title: string;
        createdAt: number;
        collection: FavouriteCollection;
      };
  const rows = createKeyedRows<MixedItem>(
    () =>
      mixed()
        ? sortedPersonalRows<MixedItem>(
            [
              ...sections.flatMap((section) =>
                section.kind === "tracks" || !activity(section.kind) ? section.items : [],
              ),
              ...(props.collections?.rows ?? []).map((collection) => ({
                kind: "collection" as const,
                reference: collection.id,
                title: collection.name,
                createdAt: collection.createdAt,
                collection,
              })),
            ],
            props.sort ?? "added",
            !!props.reverse,
            (row) => row.title,
            (row) => row.createdAt,
          )
        : [],
    (row) => row.reference,
  );

  return (
    <Show when={!waiting()} fallback={<PageLoader deferred={!!props.initialPending} />}>
      <Show
        when={
          props.kind !== "all" ||
          !!props.collections ||
          sections.some((section) => section.items.length || activity(section.kind))
        }
        fallback={
          <EmptyState icon={favourite() ? "heart" : "star"}>
            {favourite()
              ? t("Aucun favori dans cette sélection.")
              : t("Aucun élément noté dans cette sélection.")}
          </EmptyState>
        }
      >
        <Show
          when={mixed()}
          fallback={
            <>
              <For each={visibleSections()}>
                {(section) => (
                  <section class="rated-section" aria-label={section.title}>
                    <Show when={props.kind === "all"}>
                      <h2>{section.title}</h2>
                    </Show>
                    <Show when={section.kind === "tracks"}>{trackError()}</Show>
                    <Show when={!activity(section.kind)}>
                      <Show
                        when={section.items.length}
                        fallback={
                          <EmptyState icon={favourite() ? "heart" : "star"}>
                            {section.empty}
                          </EmptyState>
                        }
                      >
                        <PersonalItemGrid
                          items={section.items}
                          summary={rating()}
                          artwork={props.artwork}
                          actions={props.actions}
                          source={props.source}
                          details={props.details}
                        />
                      </Show>
                      <Show when={section.kind === "tracks"}>{props.children}</Show>
                    </Show>
                  </section>
                )}
              </For>
              <Show when={props.collections}>
                {(cards) => (
                  <FavouriteCollectionResults cards={cards()} heading={props.kind === "all"} />
                )}
              </Show>
            </>
          }
        >
          <section class="rated-section" aria-label={favourite() ? t("Favoris") : t("Notes")}>
            <div class="album-grid">
              <For each={rows.keys()}>
                {(key) => {
                  const row = createMemo(rows.row(key));
                  const collection = createMemo(() => {
                    const value = row();
                    return value.kind === "collection" ? value.collection : undefined;
                  });
                  return (
                    <Show
                      when={collection()}
                      fallback={
                        <PersonalItemCard
                          item={row() as PersonalItem}
                          artwork={props.artwork}
                          actions={props.actions}
                          source={props.source}
                          details={props.details}
                          summary={rating()}
                        />
                      }
                    >
                      {(item) => {
                        const cards = props.collections;
                        return (
                          cards && <FavouriteCollectionCard row={item()} cards={cards} showKind />
                        );
                      }}
                    </Show>
                  );
                }}
              </For>
            </div>
            <Show when={props.collections}>
              {(cards) => <FavouriteCollectionFeedback cards={cards()} />}
            </Show>
            {trackError()}
            {props.children}
          </section>
        </Show>
      </Show>
    </Show>
  );
}
