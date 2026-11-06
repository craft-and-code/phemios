import { For, Show, type JSX } from "solid-js";
import {
  globalKinds,
  isMusicSearchKind,
  type GlobalKind,
  type GlobalHit,
  type GlobalReply,
} from "../library/global-search";
import { sourceLabel, type SourceId } from "../library/sources";
import { AlbumCardView } from "./AlbumCardView";
import { Pagination } from "./Pagination";
import { EmptyState } from "./EmptyState";
import { t } from "../i18n";
import { musicEntityLink } from "../library/music-entity";
import { RelationsEntry } from "./RelationsEntry";
const labels = {
  artists: "Artistes",
  albums: "Albums",
  tracks: "Pistes",
  collections: "Collections",
  works: "Œuvres",
  recordings: "Enregistrements",
  release_groups: "Groupes d’éditions",
} as const;
/** Both engines retain their own identities, counts and independent result pages. */
export function GlobalSearchResults(props: {
  reply?: GlobalReply | undefined;
  kind: GlobalKind | "all";
  busy: boolean;
  onKind: (kind: GlobalKind) => void;
  onPage: (source: SourceId, offset: number) => void;
  artwork: (kind: GlobalKind, item: GlobalHit) => JSX.Element;
  actions: (kind: GlobalKind, item: GlobalHit, source: SourceId) => JSX.Element;
}) {
  const href = (category: GlobalKind, item: GlobalHit, source: SourceId) =>
    category === "collections"
      ? `#/collections?source=${source}&id=${encodeURIComponent(item.id ?? "")}`
      : musicEntityLink(item.reference ?? "");
  return (
    <>
      {" "}
      <For
        each={globalKinds.filter(
          (category) =>
            props.kind === category ||
            (props.kind === "all" &&
              (!isMusicSearchKind(category) ||
                props.reply?.sources.some((row) => row.groups[category]))),
        )}
      >
        {(category) => (
          <section class="global-search-group" aria-label={t(labels[category])}>
            <div class="section-heading">
              <h2>{t(labels[category])}</h2>
              <Show
                when={
                  props.kind === "all" &&
                  props.reply?.sources.some((row) => (row.groups[category]?.total ?? 0) > 8)
                }
              >
                <button onClick={() => props.onKind(category)}>
                  {t("Voir tous les résultats")}
                </button>
              </Show>
            </div>
            <For each={props.reply?.sources ?? []}>
              {(row) => (
                <Show when={row.groups[category]}>
                  {(page) => (
                    <div class="global-search-source">
                      <div class="global-search-source-heading">
                        <span>{sourceLabel(row.source)}</span>
                        <span class="muted">{t("{0} résultat(s)", page().total)}</span>
                      </div>
                      <div class="album-grid">
                        <For each={page().items}>
                          {(item) => (
                            <AlbumCardView
                              href={href(category, item, row.source)}
                              title={item.title}
                              year={item.detail}
                              artwork={props.artwork(category, item)}
                              actions={props.actions(category, item, row.source)}
                              details={<RelationsEntry reference={item.reference} compact />}
                            />
                          )}
                        </For>
                      </div>
                      <Show when={props.kind !== "all" && page().total > 50}>
                        <Pagination
                          offset={page().offset}
                          size={50}
                          total={page().total}
                          count={page().items.length}
                          busy={props.busy}
                          onOffset={(value) => props.onPage(row.source, value)}
                        />
                      </Show>
                      <Show when={!page().total}>
                        <EmptyState icon="search">{t("Aucun résultat.")}</EmptyState>
                      </Show>
                    </div>
                  )}
                </Show>
              )}
            </For>
          </section>
        )}
      </For>
    </>
  );
}
