import { LibraryConnectionPrompt } from "../components/LibraryConnectionPrompt";
import { createSortScrollRetention } from "../navigation/sort-scroll";
import {
  CATALOGUE_PREFETCH_LIMIT,
  CATALOGUE_RENDER_SIZE,
  scrollCatalogueLimit,
} from "../library/catalogue-window";
import { CatalogueTail } from "../components/CatalogueTail";
import { createCatalogueScroll, joinCatalogueRows } from "../library/catalogue-scroll";
import { AlbumCardView } from "../components/AlbumCardView";
import { useViewSession } from "../navigation/ViewSession";
import { createKeyedRows } from "../library/keyed-rows";
import { LabelLogoCredit } from "../components/LabelLogoCredit";
import { LabelLogo } from "../components/LabelLogo";
import { Feedback } from "../components/Feedback";
import { AlbumCount } from "../components/AlbumCount";
import { ResultCount } from "../components/ResultCount";
import { StickyHeader } from "../components/StickyHeader";
import { PageLoader } from "../components/PageLoader";
import { EmptyState } from "../components/EmptyState";
import { createMemo, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { publicCatalogSources, cachedLabelPage } from "../library/offline-catalog";
import { parseLabelPage } from "../library/labels";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { sourceLabel } from "../library/sources";
import { SourceBadge } from "../components/SourceBadge";
import { CoverPlay } from "../components/CoverPlay";
import { Icon } from "../components/Icon";
/** Explicit bounded browsing never fetches biographies from external providers. */
export function LabelsPage(props: { query: string }) {
  const library = useLibrary();
  const sortScroll = createSortScrollRetention();
  const [sort, setSort] = useViewSession().control("labelsSort"),
    [descending, setDescending] = useViewSession().control("labelsDescending");
  const sources = createMemo(() =>
    publicCatalogSources(library.publicSnapshot, library.trackSources()),
  );
  const authority = createMemo(() =>
    JSON.stringify(
      sources().map(({ source, online, identity, snapshot, scannedAt }) => [
        source,
        online ? identity : [snapshot?.server, snapshot?.accountId],
        scannedAt,
        snapshot?.catalogueOnDemand?.revision,
      ]),
    ),
  );
  const selection = createMemo(() => ({
    owners: { local: library.localSession(), server: library.serverSession() },
    policy: library.parental.viewScope(),
    authority: authority(),
    query: props.query.trim(),
    sort: sort(),
    descending: descending(),
  }));
  const [pagePosition, setPagePosition] = createSignal<{
    selection: ReturnType<typeof selection>;
    offset: number;
  }>();
  const offset = () => {
    const position = pagePosition();
    return position?.selection === selection() ? position.offset : 0;
  };
  const setOffset = (offset: number) => setPagePosition({ selection: selection(), offset });
  const window = createMemo(() => ({ selection: selection(), offset: offset() }));
  const limit = () => scrollCatalogueLimit(offset());
  const pages = createDiagnosticRead(
    () => (sources().length ? { window: window(), sources: sources() } : false),
    ({ window: { selection: key, offset }, sources }) => {
      const size = scrollCatalogueLimit(offset);
      return Promise.all(
        sources.map(async (source) => {
          try {
            const cached = () =>
              cachedLabelPage(source.snapshot, key.query, offset, key.sort, key.descending, size);
            let page;
            const owner = key.owners[source.source];
            if (source.online && owner) {
              let raw: unknown;
              try {
                raw = await requestAede(
                  "/api/v1/labels",
                  {
                    offset: String(offset),
                    limit: String(size),
                    sort: key.sort,
                    order: key.descending ? "desc" : "asc",
                    ...(key.query ? { q: key.query } : {}),
                  },
                  "GET",
                  undefined,
                  source.source,
                  owner,
                );
              } catch (failure) {
                if (!source.snapshot?.labels) throw failure;
                page = cached();
              }
              if (page === undefined)
                page = parseLabelPage(
                  raw,
                  offset,
                  source.source,
                  source.scannedAt,
                  source.snapshot?.catalogueOnDemand?.revision,
                  size,
                );
            } else page = cached();
            return { ...page, source: source.source };
          } catch (failure) {
            return {
              items: [],
              total: 0,
              source: source.source,
              error: failure instanceof Error ? failure.message : String(failure),
            };
          }
        }),
      );
    },
    { retainWithin: (key) => key.window },
  );
  const scroll = createCatalogueScroll(
    selection,
    offset,
    () => {
      const results = pages.current();
      return results?.every((page) => !("error" in page))
        ? { results, items: results.flatMap((page) => page.items) }
        : undefined;
    },
    (previous, next) => {
      if (
        previous.results.length !== next.results.length ||
        next.results.some(
          (page, index) =>
            previous.results[index]?.source !== page.source ||
            previous.results[index]?.total !== page.total,
        )
      )
        return;
      const items = joinCatalogueRows(previous.items, next.items);
      return items && { results: next.results, items };
    },
  );
  const current = () => scroll.current()?.results ?? pages.current() ?? [];
  const failure = () =>
    scroll.error() ||
    pages.error() ||
    pages
      .current()
      ?.map((page) => ("error" in page ? `${sourceLabel(page.source)} · ${page.error}` : ""))
      .filter(Boolean)
      .join(" · ") ||
    "";
  const more = () => current().some((page) => page.total > offset() + limit());
  const total = () => {
    const results = current();
    return results.length && results.every((page) => !("error" in page))
      ? results.reduce((sum, page) => sum + page.total, 0)
      : undefined;
  };
  const [displayed, setDisplayed] = createSignal(CATALOGUE_RENDER_SIZE);
  const labels = () => scroll.current()?.items ?? current().flatMap((page) => page.items);
  const buffered = () => displayed() < labels().length;
  const rows = createKeyedRows(
    () => labels().slice(0, displayed()),
    (label) => label.reference,
  );
  return (
    <section class="page labels-page">
      <StickyHeader>
        <div class="label-toolbar">
          <ResultCount value={total()} />
          <button
            class="icon-button"
            title={t("Trier par nom")}
            aria-label={t("Trier par nom")}
            aria-pressed={sort() === "name"}
            onClick={() => setSort("name")}
          >
            <Icon name="alphabet" />
          </button>
          <button
            class="icon-button"
            title={t("Trier par nombre d’albums")}
            aria-label={t("Trier par nombre d’albums")}
            aria-pressed={sort() === "albums"}
            onClick={() => setSort("albums")}
          >
            <Icon name="disc" />
          </button>
          <button
            class="icon-button"
            title={t("Inverser le tri")}
            aria-label={t("Inverser le tri")}
            aria-pressed={descending()}
            onPointerDown={sortScroll.capture}
            onKeyDown={sortScroll.capture}
            onClick={(event) => sortScroll.run(event, () => setDescending(!descending()))}
          >
            <Icon name="sort" />
          </button>
        </div>
      </StickyHeader>
      <Show when={!library.restoringSessions() && !library.busy() && !sources().length}>
        <Show
          when={library.localSession() || library.serverSession()}
          fallback={<LibraryConnectionPrompt />}
        >
          <EmptyState icon="label">{t("Aucun label dans cette sélection.")}</EmptyState>
        </Show>
      </Show>
      <Show
        when={
          (library.restoringSessions() || library.busy() || pages.loading()) && !current().length
        }
      >
        <PageLoader />
      </Show>
      <Feedback error persistent message={failure()} />
      <div class="album-grid">
        <For each={rows.keys()}>
          {(reference) => {
            const label = rows.row(reference);
            return (
              <AlbumCardView
                reference={label().reference}
                href={`#/label/${encodeURIComponent(label().reference)}`}
                title={label().name}
                year=""
                rating={<AlbumCount value={label().releaseCount} />}
                details={<LabelLogoCredit reference={label().reference} available={label().logo} />}
                source={<SourceBadge reference={label().reference} />}
                artwork={
                  <div class="artwork real-art label-card-artwork">
                    <LabelLogo
                      reference={label().reference}
                      name={label().name}
                      available={label().logo}
                      large
                    />
                  </div>
                }
                actions={
                  <CoverPlay reference={label().reference} title={label().name} withFavourite />
                }
              />
            );
          }}
        </For>
      </div>
      <Show
        when={current().length > 0 && current().every((page) => !page.total && !("error" in page))}
      >
        <EmptyState icon="label">{t("Aucun label dans cette sélection.")}</EmptyState>
      </Show>
      <Show when={buffered() || more() || (pages.pending() && offset() > 0) || failure()}>
        <CatalogueTail
          busy={pages.pending()}
          rendered={displayed()}
          prefetch={more() && (total() ?? Infinity) <= CATALOGUE_PREFETCH_LIMIT}
          error={failure()}
          onMore={() => {
            if (buffered()) setDisplayed((limit) => limit + CATALOGUE_RENDER_SIZE);
            else setOffset(offset() + limit());
          }}
          onRetry={() => (scroll.error() ? setOffset(0) : pages.refetch())}
        />
      </Show>
    </section>
  );
}
