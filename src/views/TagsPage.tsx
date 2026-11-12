import { TaggedCardView } from "../components/TaggedCardView";
import { useViewSession } from "../navigation/ViewSession";
import { Feedback } from "../components/Feedback";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { CatalogActions } from "../components/CatalogActions";
import { PersonalSortSelect } from "../components/PersonalSortSelect";
import { sortedPersonalRows } from "../library/personal-sort";
import { AccountNotice } from "../components/AccountNotice";
import { PageLoader } from "../components/PageLoader";
import { StickyHeader } from "../components/StickyHeader";
import { TagsFilters } from "../components/TagsFilters";
import { CoverPlay } from "../components/CoverPlay";
import { EmptyState } from "../components/EmptyState";
import { batch, createMemo, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { tagCatalog, taggedEntries, taggedTrackWindow } from "../library/tag-catalog";
import { cachedTagCard, parseTagCard } from "../library/tag-cards";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "../library/sources";
import { SourceBadge } from "../components/SourceBadge";
import { Icon } from "../components/Icon";
import { SelectionCollection } from "../components/SelectionCollection";
import { tagCollectionExpression } from "../library/personal-collection";
/** Every personal tagged target gets a card; unavailable references remain visible in the result count. */
export function TagsPage(props: {
  query: string;
  selected: readonly string[];
  onSelect: (tags: readonly string[]) => void;
  offset: number;
  setOffset: (offset: number) => void;
}) {
  const library = useLibrary(),
    annotations = () => Object.values(library.annotations);
  const controls = useViewSession(),
    [order, setOrder] = controls.control("tagsSort"),
    [reverse, setReverse] = controls.control("tagsReverse"),
    [compact, setCompact] = controls.control("tagsCompact");
  const vocabulary = createMemo(() => tagCatalog(annotations()));
  const cachedTitles = createMemo(
    () =>
      new Map([
        ...library.artists().map((row) => [row.reference, row.name] as const),
        ...library.albums().map((row) => [row.reference, row.title] as const),
      ]),
  );
  const title = (row: { reference: string; catalogue_title?: string }) =>
    row.catalogue_title || cachedTitles().get(row.reference);
  const entries = createMemo(() =>
    sortedPersonalRows(
      taggedEntries(annotations(), props.selected, props.query),
      order(),
      reverse(),
      title,
      (row) => row.created_at,
    ),
  );
  const offset = () =>
    Math.min(props.offset, Math.max(0, Math.ceil(entries().length / 10) - 1) * 10);
  const targets = () => entries().slice(offset(), offset() + 10);
  const cached = (reference: string) =>
    cachedTagCard(reference, library.artists(), library.albums());
  const details = createDiagnosticRead(
    () => ({
      references: entries().map((row) => row.reference),
      offset: offset(),
      local: library.localSession(),
      server: library.serverSession(),
      snapshot: library.snapshot(),
    }),
    (key, admission) =>
      taggedTrackWindow(
        key.references,
        key.offset,
        async (reference) => {
          const known = cached(reference);
          if (known) return known;
          const session = key[referenceSource(reference)];
          if (!session)
            throw new Error(t("Connectez-vous pour accéder aux données de votre compte."));
          const path = reference.startsWith("artist:")
            ? "artist"
            : reference.startsWith("release:")
              ? "album"
              : reference.startsWith("track:")
                ? "track"
                : undefined;
          if (!path) throw new Error(t("Cet élément n’a pas encore de vue dédiée."));
          const card = parseTagCard(
            await requestAede(
              `/api/v1/${path}`,
              { ref: reference },
              "GET",
              null,
              referenceSource(reference),
              session,
            ),
            reference,
          );
          if (session !== library.sessionFor(reference)) throw new Error(t("Session invalide."));
          return card;
        },
        admission.current,
      ),
  );
  const result = (reference: string) =>
    details.current()?.find((row) => row.reference === reference);
  const card = (reference: string) => {
    const row = result(reference);
    return cached(reference) ?? (row && "track" in row ? row.track : undefined);
  };
  return (
    <section class="page result-page tags-page" classList={{ "density-compact": compact() }}>
      <StickyHeader visible={!!library.localSession() || !!library.serverSession()}>
        <TagsFilters
          query={props.query}
          vocabulary={vocabulary()}
          selected={props.selected}
          onSelect={props.onSelect}
          count={entries().length}
        >
          <CatalogActions
            leading={
              <PersonalSortSelect
                value={order()}
                reverse={reverse()}
                onChange={(value) =>
                  batch(() => {
                    props.setOffset(0);
                    setOrder(value);
                  })
                }
              />
            }
            reverseLabel={t("Inverser le tri")}
            reverse={reverse()}
            compact={compact()}
            onReverse={() =>
              batch(() => {
                props.setOffset(0);
                setReverse(!reverse());
              })
            }
            onCompact={() => setCompact(!compact())}
          >
            <SelectionCollection
              disabled={
                !entries().some((row) => referenceSource(row.reference) === library.source())
              }
              expression={tagCollectionExpression(props.selected, props.query)}
            />
          </CatalogActions>
        </TagsFilters>
      </StickyHeader>
      <AccountNotice connected={!!library.localSession() || !!library.serverSession()} />
      <Show when={order() === "alphabetical" && entries().some((row) => !title(row))}>
        <p class="notice">
          {t("Les éléments dont le nom est indisponible sont placés en fin de liste.")}
        </p>
      </Show>
      <Show when={!entries().length}>
        <EmptyState icon="tags">{t("Aucun élément tagué dans cette sélection.")}</EmptyState>
      </Show>
      <Show when={details.loading()}>
        <PageLoader />
      </Show>
      <Show when={details.error()}>
        <Feedback error persistent message={String(details.error())} />
        <button onClick={() => details.refetch()}>{t("Réessayer")}</button>
      </Show>
      <div class="album-grid tagged-grid">
        <For each={targets()}>
          {(target) => (
            <div class="tagged-card">
              <Show
                when={card(target.reference)}
                fallback={
                  <div class="tagged-placeholder">
                    <Icon name="tags" />
                    <strong>{t("Élément tagué indisponible.")}</strong>
                    <Show when={result(target.reference)}>
                      {(row) => (
                        <Feedback
                          error
                          persistent
                          message={(() => {
                            const value = row();
                            return "error" in value ? value.error : "";
                          })()}
                        />
                      )}
                    </Show>
                    <button onClick={() => details.refetch()}>{t("Réessayer")}</button>
                  </div>
                }
              >
                {(value) => (
                  <TaggedCardView
                    card={value()}
                    artwork={
                      <div class="artwork real-art tagged-artwork">
                        <Show
                          when={
                            library.image(target.reference, "portrait") ??
                            (value().cover ? library.image(value().cover!, "cover") : undefined)
                          }
                          fallback={
                            <Icon
                              name={
                                value().kind === "artist"
                                  ? "users"
                                  : value().kind === "track"
                                    ? "genres"
                                    : "disc"
                              }
                            />
                          }
                        >
                          {(url) => <img src={url()} alt="" decoding="async" />}
                        </Show>
                      </div>
                    }
                    source={<SourceBadge reference={target.reference} />}
                    actions={
                      <CoverPlay
                        reference={target.reference}
                        title={value().label}
                        append={compact()}
                      />
                    }
                  />
                )}
              </Show>
              <Show when={!card(target.reference)}>
                <SourceBadge reference={target.reference} />
              </Show>
              <Show when={!cached(target.reference) && !target.reference.startsWith("track:")}>
                <button
                  class="metadata-link"
                  disabled={!library.sessionFor(target.reference) || library.busy()}
                  onClick={() => void library.sync(referenceSource(target.reference))}
                >
                  {t("Synchroniser la bibliothèque")}
                </button>
              </Show>
            </div>
          )}
        </For>
      </div>
      <Show when={entries().length > 10}>
        <div class="page-controls">
          <button disabled={!offset()} onClick={() => props.setOffset(Math.max(0, offset() - 10))}>
            {t("Précédentes")}
          </button>
          <span>
            {offset() + 1}–{Math.min(offset() + 10, entries().length)} / {entries().length}
          </span>
          <button
            disabled={offset() + 10 >= entries().length}
            onClick={() => props.setOffset(offset() + 10)}
          >
            {t("Suivantes")}
          </button>
        </div>
      </Show>
    </section>
  );
}
