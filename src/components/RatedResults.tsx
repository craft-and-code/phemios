import { For, Show, type JSX } from "solid-js";
import { RatedItemGrid, type RatedItem } from "./RatedItemGrid";
import type { RatedKind } from "./RatedFilters";
import { PageLoader } from "./PageLoader";
import { EmptyState } from "./EmptyState";
import { Feedback } from "./Feedback";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
/** Mixed ratings keep tracks visible first, without claiming a global sort over a paged catalogue. */
export function RatedResults(props: {
  kind: RatedKind;
  albums: readonly RatedItem[];
  tracks: readonly RatedItem[];
  artists: readonly RatedItem[];
  tracksPending: boolean;
  tracksError: string;
  onRetry: () => void;
  artwork: (item: RatedItem) => JSX.Element;
  actions: (item: RatedItem) => JSX.Element;
  source?: (item: RatedItem) => JSX.Element;
  children?: JSX.Element;
}) {
  const sections = () => [
    {
      kind: "tracks",
      title: t("Titres"),
      items: props.tracks,
      empty: t("Aucun titre noté dans cette sélection."),
    },
    {
      kind: "albums",
      title: t("Albums"),
      items: props.albums,
      empty: t("Aucun album noté dans cette sélection."),
    },
    {
      kind: "artists",
      title: t("Artistes"),
      items: props.artists,
      empty: t("Aucun artiste noté dans cette sélection."),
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
          <EmptyState icon="star">{t("Aucun élément noté dans cette sélection.")}</EmptyState>
        }
      >
        <For
          each={sections().filter(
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
                <PageLoader label={t("Chargement des titres notés…")} />
              </Show>
              <Show when={section.kind === "tracks" && props.tracksError}>
                <Feedback error message={props.tracksError} durationMs={0} />
                <Button onClick={props.onRetry}>{t("Réessayer")}</Button>
              </Show>
              <Show when={section.kind !== "tracks" || !trackActivity()}>
                <Show
                  when={section.items.length}
                  fallback={<EmptyState icon="star">{section.empty}</EmptyState>}
                >
                  <RatedItemGrid
                    items={section.items}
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
