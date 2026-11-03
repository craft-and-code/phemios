import { For, Show, type JSX } from "solid-js";
import { PersonalItemGrid } from "./PersonalItemGrid";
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
  tracksPending: boolean;
  tracksError: string;
  onRetry: () => void;
  artwork: (item: PersonalItem) => JSX.Element;
  actions: (item: PersonalItem) => JSX.Element;
  source?: (item: PersonalItem) => JSX.Element;
  children?: JSX.Element;
}
/** Artists, albums, then tracks; unavailable track reads never hide accessible other groups. */
export function PersonalResults(props: PersonalResultsProps) {
  const favourite = () => props.mode === "favourites";
  // Stable group identities preserve existing cards and keyboard focus during track replies.
  const sections = [
    {
      kind: "artists",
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
      kind: "albums",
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
      kind: "tracks",
      get title() {
        return t("Titres");
      },
      get items() {
        return props.tracks;
      },
      get empty() {
        return favourite()
          ? t("Aucun titre favori dans cette sélection.")
          : t("Aucun titre noté dans cette sélection.");
      },
    },
  ];
  const trackActivity = () => props.tracksPending || !!props.tracksError;
  const any = () =>
    props.albums.length || props.tracks.length || props.artists.length || trackActivity();
  return (
    <>
      <Show
        when={props.kind !== "all" || any()}
        fallback={
          <EmptyState icon={favourite() ? "heart" : "star"}>
            {favourite()
              ? t("Aucun favori dans cette sélection.")
              : t("Aucun élément noté dans cette sélection.")}
          </EmptyState>
        }
      >
        <For
          each={sections.filter(
            (section) =>
              props.kind === section.kind ||
              (props.kind === "all" &&
                (section.items.length || (section.kind === "tracks" && trackActivity()))),
          )}
        >
          {(section) => (
            <section class="rated-section" aria-label={section.title}>
              <Show when={props.kind === "all"}>
                <h2>{section.title}</h2>
              </Show>
              <Show when={section.kind === "tracks" && props.tracksPending}>
                <PageLoader
                  label={
                    favourite()
                      ? t("Chargement des titres favoris…")
                      : t("Chargement des titres notés…")
                  }
                />
              </Show>
              <Show when={section.kind === "tracks" && props.tracksError}>
                <Feedback error message={props.tracksError} durationMs={0} />
                <Button onClick={props.onRetry}>{t("Réessayer")}</Button>
              </Show>
              <Show when={section.kind !== "tracks" || !trackActivity()}>
                <Show
                  when={section.items.length}
                  fallback={
                    <EmptyState icon={favourite() ? "heart" : "star"}>{section.empty}</EmptyState>
                  }
                >
                  <PersonalItemGrid
                    items={section.items}
                    summary={
                      favourite()
                        ? undefined
                        : (item) => <RatingSummary kind={item.kind} value={item.rating} />
                    }
                    artwork={props.artwork}
                    actions={props.actions}
                    source={props.source}
                  />
                </Show>
                <Show when={section.kind === "tracks"}>{props.children}</Show>
              </Show>
            </section>
          )}
        </For>
      </Show>
    </>
  );
}
