import { artistThumbnailImage } from "../library/artist-presentation";
import { catalogAlbumEditions } from "../library/group-album-editions";
import { CATALOGUE_PREFETCH_LIMIT, CATALOGUE_RENDER_SIZE } from "../library/catalogue-window";
import { CatalogueTail } from "../components/CatalogueTail";
import { createKeyedRows } from "../library/keyed-rows";
import { createCatalogueFacets } from "../library/catalogue-facets";
import { Pagination } from "../components/Pagination";
import { PageLoader } from "../components/PageLoader";
import {
  CATALOGUE_PAGE_SIZE,
  catalogueFilters,
  createDemandCatalogue,
} from "../library/demand-catalogue";
import { referenceSource, type SourceId } from "../library/sources";
import { compareAlbumDates } from "../library/album-date-order";
import { annotateAlbum } from "../library/album-annotation";
import { alignedCatalogueRow, scrollToAlbum, visibleCatalogueRow } from "../library/alphabet";
import { navigationViewport } from "../navigation/scroll-position";
import type { CatalogueViewportNavigation } from "../navigation/history";
import { AlphabetRail } from "../components/AlphabetRail";
import { albumInitial, alphabetVisible, albumAlphabetTitle } from "../library/alphabet";
import { createToolPreferences } from "../library/tool-preferences";
import { composerAlbumOrder, composerAlbumNames, composerAlbumCredits } from "../library/composers";
import {
  continuousAlbumCatalogue,
  supportsCoverFlow,
  type CatalogueLayoutChange,
} from "../navigation/catalog-presentation";
import { AlbumCount } from "../components/AlbumCount";
import { ArtistGallery } from "../components/ArtistGallery";
import type { ArtistView } from "../library/tool-preferences";
import { createAlbumListening } from "../library/album-listening";
import { LibraryConnectionPrompt } from "../components/LibraryConnectionPrompt";
import { Feedback } from "../components/Feedback";
import { ChoiceChips } from "../components/ChoiceChips";
import type { CoverPosition } from "../visualizer/cover-position";
import { CoverFlow } from "../components/CoverFlow";
import { EmptyState } from "../components/EmptyState";
import { locale } from "../i18n";
import { t, countryName } from "../i18n";
import { SourceBadge } from "../components/SourceBadge";
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
  For,
  Show,
} from "solid-js";
import { CountryExplorer } from "../components/CountryExplorer";
import { AlbumCardView } from "../components/AlbumCardView";
import { AlbumGrid } from "../components/AlbumGrid";
import { CoverPlay } from "../components/CoverPlay";
import { Artwork } from "../components/Artwork";
import { useLibrary } from "../library/context";
import { browseArtists, selectCountries } from "../library/selection";
import { catalogIndex, artistCardSelection } from "../library/index";
import {
  compareAlbumTitles,
  filterAlbums,
  filterArtists,
  normalizeName,
  selectedGenres,
} from "../library/filtering";
import type { Album, Filters } from "../library/types";
import type { TrackHistogram } from "../library/track-page";
import {
  sectionIcon,
  artistCatalog,
  albumListeningCatalog,
  type Section,
} from "../navigation/routes";

/** Group only sourced origins; catalog indexes preserve credits and cover placement. */
export interface LibraryPageProps {
  section: Section;
  compact: boolean;
  now: number;
  artistView: ArtistView;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  reverse: boolean;
  chronological?: boolean;
  coverFlow?: boolean;
  coverSize?: number;
  coverPosition: CoverPosition;
  bindCatalogueLayout?: (change: CatalogueLayoutChange) => () => void;
  baseAlbums?: readonly Album[] | undefined;
  label?: string | undefined;
  navigation?: CatalogueViewportNavigation;
  onDemandCount?: (count: number | undefined) => void;
  onDemandHistogram?: (value: TrackHistogram | undefined) => void;
}
/** Shared rendering keeps an admitted collection inside the same album presentations. */
export function LibraryPage(props: LibraryPageProps) {
  const library = useLibrary();
  const tools = createToolPreferences();
  const sources = ["local", "server"] as const;
  const indexedCatalogue = (source: SourceId) => library.publicSnapshot(source)?.catalogueOnDemand;
  const baseAlbums = () => props.baseAlbums ?? library.albums();
  const facets = createCatalogueFacets(() => props.section);
  const frenchRegions = new Intl.DisplayNames(["fr"], { type: "region" });
  const countryKey = (value: string | null) => {
    if (!value) return value;
    return (
      facets
        .current()
        ?.keys.find(
          (key) =>
            key === value ||
            (!!key &&
              /^[A-Z]{2}$/.test(key) &&
              (countryName(key, key) === value || frenchRegions.of(key) === value)),
        ) ?? value
    );
  };
  const principals = createMemo(() => browseArtists(library.artists(), library.albums()));
  const countrySignedOut = () =>
    props.section === "countries" && !library.localSession() && !library.serverSession();
  const countryNeedsConnection = () => countrySignedOut() && !library.demo && !principals().length;
  const continuousAlbums = () =>
    props.baseAlbums === undefined && continuousAlbumCatalogue(props.section);
  const scrollComposers = () => props.section === "composers" && props.baseAlbums === undefined;
  const continuousBrowse = () =>
    continuousAlbums() ||
    (!scrollComposers() && !!props.coverFlow && supportsCoverFlow(props.section));
  const librarySize = () => {
    const artists = props.section === "artists";
    const cached = (artists ? principals() : baseAlbums()).filter(
      (row) => !indexedCatalogue(referenceSource(row.reference)),
    );
    return (
      cached.length +
      sources.reduce(
        (total, source) =>
          total + (indexedCatalogue(source)?.[artists ? "artists" : "albums"] ?? 0),
        0,
      )
    );
  };
  const railThreshold = createMemo(() =>
    props.section === "artists"
      ? tools.value().artistAlphabetThreshold
      : tools.value().albumAlphabetThreshold,
  );
  const railEligible = () =>
    props.baseAlbums === undefined &&
    !props.chronological &&
    alphabetVisible(librarySize(), railThreshold(), false, props.section);
  const renderInBatches = () => continuousAlbums() || scrollComposers();
  const [displayed, setDisplayed] = createSignal(CATALOGUE_RENDER_SIZE);
  const displayedAlbums = () => (renderInBatches() ? albums().slice(0, displayed()) : albums());
  const [albumTail, setAlbumTail] = createSignal<HTMLDivElement>();
  createEffect(() => {
    const tail = albumTail();
    void displayed();
    if (!tail || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setDisplayed((limit) => limit + CATALOGUE_RENDER_SIZE);
      },
      { root: tail.closest("[data-navigation-scroll], main"), rootMargin: "320px" },
    );
    observer.observe(tail);
    onCleanup(() => observer.disconnect());
  });
  const showHistogram = () => !!props.onDemandHistogram && props.filters.mode !== "none";
  const deferredAlbums = createDemandCatalogue(
    "albums",
    () =>
      props.baseAlbums === undefined &&
      ["albums", "compilations", "boxsets", "composers", "genres"].includes(props.section)
        ? {
            query: {
              separate_editions: String(tools.value().artistEditionView === "separate"),
              ...catalogueFilters(props.filters, !props.chronological && props.reverse, props.now),
              ...(props.section === "compilations" ? { compilation: "true" } : {}),
              ...(props.section === "boxsets" ? { boxset: "true" } : {}),
              ...(props.section === "composers" ? { view: "composers" } : {}),
              ...(props.section === "genres" && selectedGenres(props.filters).length
                ? { view: "genres", genres: JSON.stringify(selectedGenres(props.filters)) }
                : {}),
            },
            alphabet: !continuousBrowse() && railEligible(),
            scroll: scrollComposers(),
            ...(props.section === "composers" && props.filters.composers
              ? { composers: props.filters.composers }
              : {}),
          }
        : false,
    continuousBrowse,
    showHistogram,
    props.navigation?.retainedCatalogue,
  );
  const deferredArtists = createDemandCatalogue(
    "artists",
    () =>
      artistCatalog(props.section) && !countrySignedOut()
        ? {
            alphabet: railEligible(),
            query: {
              ...catalogueFilters(props.filters, props.reverse),
              ...(props.section === "artists" ? { view: "artists" } : {}),
              ...(props.section === "countries"
                ? {
                    view: "countries",
                    countries: JSON.stringify((props.filters.countries ?? []).map(countryKey)),
                  }
                : {}),
            },
          }
        : false,
    false,
    showHistogram,
    props.navigation?.retainedCatalogue,
  );
  const deferred = () => (artistCatalog(props.section) ? deferredArtists : deferredAlbums);
  onCleanup(() => {
    props.onDemandCount?.(undefined);
    props.onDemandHistogram?.(undefined);
  });
  createEffect(() => props.onDemandHistogram?.(deferred().histogram()));
  const cachedOnly = (reference: string) =>
    !library.publicSnapshot(referenceSource(reference))?.catalogueOnDemand;

  const listeningCheckpoint = (source: "local" | "server") =>
    createMemo<string | undefined>((previous) => library.listeningCheckpoint(source) ?? previous);
  const localListening = listeningCheckpoint("local"),
    serverListening = listeningCheckpoint("server");
  const listening = createAlbumListening({
    enabled: () => !library.demo && albumListeningCatalog(props.section),
    session: (source) => (source === "local" ? library.localSession() : library.serverSession()),
    checkpoint: () => {
      const catalog = (["local", "server"] as const)
        .map((source) => {
          const snapshot = library.publicSnapshot(source);
          return `${snapshot?.scannedAt ?? 0}:${snapshot?.catalogueOnDemand?.revision ?? ""}`;
        })
        .join("|");
      return `${catalog}:${localListening() ?? ""}:${serverListening() ?? ""}`;
    },
  });
  const unplayed = (album: Album) =>
    albumListeningCatalog(props.section) && listening.completed(album.reference) === false;
  const index = createMemo(() => catalogIndex(library.artists(), library.albums()));
  const genreArtists = createMemo(() =>
    library.artists().filter((artist) => index().albumsByArtist.has(artist.reference)),
  );
  const countries = () => (props.filters.countries ?? []).map(countryKey);
  const setCountry = (value: string | null | undefined, additive = false) =>
    props.setFilters({
      ...props.filters,
      countries: selectCountries(countries(), value, additive),
    });
  const genres = () => selectedGenres(props.filters);
  const countryOrigins = createMemo(() => {
    if (!deferredArtists.active()) return principals();
    const origins = new Map<
      string | null,
      Pick<import("../library/types").Artist, "country" | "countryCode">
    >();
    for (const artist of principals().filter((row) => cachedOnly(row.reference))) {
      const key = artist.countryCode ?? artist.country;
      origins.set(key, { ...artist, country: key });
    }
    for (const country of facets.current()?.keys ?? [])
      origins.set(country, {
        country,
        ...(country && /^[A-Z]{2}$/.test(country) ? { countryCode: country } : {}),
      });
    return [...origins.values()];
  });

  const setGenre = (genre: string | undefined) =>
    props.setFilters({
      ...props.filters,
      genre: undefined,
      genres:
        genre === undefined
          ? []
          : genres().includes(genre)
            ? genres().filter((value) => value !== genre)
            : [...genres(), genre],
    });
  const compare = (a: string, b: string) =>
    normalizeName(a).localeCompare(normalizeName(b), locale()) * (props.reverse ? -1 : 1);
  // Indexed pages must keep the engine's collation, including across source windows.
  const compareKey = (a: string, b: string) =>
    (a < b ? -1 : a > b ? 1 : 0) * (props.reverse ? -1 : 1);
  const engineOrder = (
    a: string,
    b: string,
    page: ReturnType<ReturnType<typeof deferred>["current"]>,
  ) => {
    const left = page?.browse.get(a),
      right = page?.browse.get(b);
    return left && right
      ? compareKey(left.name, right.name) || compareKey(left.title ?? "", right.title ?? "")
      : undefined;
  };
  const artists = createMemo(() => {
    const matched = filterArtists(
      deferredArtists.active()
        ? principals().filter((artist) => cachedOnly(artist.reference))
        : principals(),
      library.albums(),
      props.filters,
    );
    const page = deferredArtists.current();
    if (!matched.length && page?.total !== undefined && page.browse.size === page.items.length)
      return page.items;
    return [...matched, ...(page?.items ?? [])].sort(
      (a, b) =>
        engineOrder(a.reference, b.reference, page) ??
        (compare(a.sortName || a.name, b.sortName || b.name) || compare(a.name, b.name)),
    );
  });
  const displayedAlbumPage = () =>
    deferredAlbums.current() ?? (props.coverFlow ? deferredAlbums.pageDuringJump() : undefined);
  const cataloguePending = () =>
    deferred().active() && !deferred().current() && !deferred().error();
  const catalogueUnavailable = () =>
    !!deferred().error() && !(artistView() ? artists() : albums()).length;
  const artistRows = createKeyedRows(artists, (artist) => artist.reference);
  const catalogueAlbums = createMemo(() =>
    catalogAlbumEditions(
      baseAlbums(),
      props.section,
      library.annotations,
      tools.value().artistEditionView === "separate",
    ),
  );
  const albums = createMemo(() => {
    const matched = filterAlbums(
      deferredAlbums.active()
        ? catalogueAlbums().filter((album) => cachedOnly(album.reference))
        : catalogueAlbums(),
      library.artists(),
      props.filters,
      props.now,
    );
    const page = displayedAlbumPage();
    const onlyIndexed = !matched.length;
    for (const album of page?.items ?? [])
      matched.push(annotateAlbum(album, library.annotations[album.reference]));
    if (props.chronological)
      return matched.sort((a, b) => compareAlbumDates(a, b, props.reverse, locale()));
    if (onlyIndexed && page?.browse.size === matched.length) {
      return page.total === undefined || continuousBrowse()
        ? matched.sort((a, b) => engineOrder(a.reference, b.reference, page) ?? 0)
        : matched;
    }
    return props.section === "composers"
      ? composerAlbumOrder(matched, library.artists(), props.filters.composers, props.reverse)
      : [...matched].sort(
          (a, b) => compareAlbumTitles(a.title, b.title, locale()) * (props.reverse ? -1 : 1),
        );
  });
  const composerNames = createMemo(() =>
    props.section === "composers"
      ? composerAlbumNames(
          deferredAlbums.active() ? albums() : library.albums(),
          library.artists(),
          props.filters.composers,
        )
      : undefined,
  );
  const composerCredits = createMemo(() =>
    props.section === "composers" && !props.coverFlow
      ? composerAlbumCredits(albums(), library.artists(), props.filters.composers)
      : undefined,
  );
  const artistView = () => artistCatalog(props.section);
  createEffect(() => {
    const page = deferred().current();
    if (!page || page.error) return props.onDemandCount?.(undefined);
    const cached = (artistCatalog(props.section) ? artists() : albums()).filter((row) =>
      cachedOnly(row.reference),
    ).length;
    props.onDemandCount?.(page.resultCount + cached);
  });
  let results: HTMLDivElement | undefined;
  const hasAlphabet = () => {
    if (props.coverFlow || !railEligible()) return false;
    if (props.section === "albums" && continuousAlbums()) return true;
    const catalogue = deferred();
    const page = catalogue.current() ?? catalogue.pageDuringJump();
    const rows = props.section === "artists" ? artists() : albums();
    const count = catalogue.active()
      ? (page?.resultCount ?? 0) + rows.filter((row) => cachedOnly(row.reference)).length
      : rows.length;
    return alphabetVisible(count, railThreshold(), false, props.section);
  };
  const rowSelector = () => (artistView() ? "[data-artist-reference]" : "[data-album-reference]");
  const rowReference = (row: HTMLElement) =>
    row.dataset.artistReference ?? row.dataset.albumReference ?? "";
  const rowFor = (reference: string) =>
    Array.from(results?.querySelectorAll<HTMLElement>(rowSelector()) ?? []).find(
      (row) => rowReference(row) === reference,
    );
  const browseInitial = (reference: string) =>
    (artistView() ? deferredArtists.current() : displayedAlbumPage())?.browse.get(reference)
      ?.initial;
  const alphabetTitle = (album: Album) => albumAlphabetTitle(props.section, album, composerNames());
  const alphabetInitials = createMemo(
    () =>
      new Map(
        props.section === "artists"
          ? artists().map((row) => [
              row.reference,
              browseInitial(row.reference) ?? albumInitial(row.sortName || row.name),
            ])
          : albums().map((row) => [
              row.reference,
              browseInitial(row.reference) ?? albumInitial(alphabetTitle(row)),
            ]),
      ),
  );
  const available = () => [
    ...new Set([...deferred().availableLetters(), ...alphabetInitials().values()]),
  ];
  const [requested, request] = createSignal<{
    target: NonNullable<ReturnType<ReturnType<typeof deferred>["jumpToLetter"]>>;
    key: string | undefined;
  }>();
  const activeRequest = () => {
    const value = requested();
    return value?.key === deferred().position()?.key ? value : undefined;
  };
  const [layoutLanding, setLayoutLanding] = createSignal<{
    reference: string;
    filters: Filters;
    reverse: boolean;
  }>();
  if (props.bindCatalogueLayout) {
    onCleanup(
      props.bindCatalogueLayout((apply, next) => {
        const row = props.coverFlow ? undefined : visibleCatalogueRow(results, rowSelector());
        const reference = props.coverFlow
          ? props.coverPosition.current()
          : (row && rowReference(row)) || layoutLanding()?.reference;
        batch(() => {
          if (reference && next === "cover-flow")
            props.coverPosition.select(reference, props.reverse);
          request(undefined);
          apply();
          setLayoutLanding(
            reference ? { reference, filters: props.filters, reverse: props.reverse } : undefined,
          );
        });
      }),
    );
  }
  createEffect(() => {
    const target = layoutLanding();
    if (!target) return;
    if (target.filters !== props.filters || target.reverse !== props.reverse) {
      setLayoutLanding(undefined);
      return;
    }
    const ordered = artistView() ? artists() : albums();
    const at = ordered.findIndex((row) => row.reference === target.reference);
    if (props.coverFlow) {
      if (at >= 0 || !deferredAlbums.loading()) setLayoutLanding(undefined);
      return;
    }
    if (at < 0) {
      if (deferred().pending()) return;
      if (scrollComposers() && deferredAlbums.current()?.more && !deferredAlbums.error())
        untrack(deferredAlbums.appendScroll);
      else setLayoutLanding(undefined);
      return;
    }
    if (renderInBatches()) setDisplayed((limit) => Math.max(limit, at + 1));

    const frame = requestAnimationFrame(() => {
      const node = rowFor(target.reference);
      if (node) scrollToAlbum(node);
      setLayoutLanding(undefined);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const jumpIndexed = (letter: string) => {
    const target = deferred().jumpToLetter(letter);
    if (!target) return false;
    request({ target, key: deferred().position()?.key });
    return true;
  };
  const landing = createMemo(() => {
    const pending = activeRequest(),
      page = deferred().current();
    if (!pending || pending.target !== page?.alphabetTarget) return;
    const refs = new Set(page.landing);
    const row = (artistView() ? artists() : albums()).find((row) => refs.has(row.reference));
    return row ? { reference: row.reference, letter: pending.target.letter } : undefined;
  });
  createEffect(() => {
    const target = landing();
    if (scrollComposers() && target && !props.coverFlow) {
      const at = albums().findIndex((row) => row.reference === target.reference);
      setDisplayed((limit) => Math.max(limit, at + 1));
    }
    const needsTarget = activeRequest() && !target;
    if (
      scrollComposers() &&
      (props.coverFlow || needsTarget) &&
      deferredAlbums.current()?.more &&
      !deferredAlbums.pending() &&
      !deferredAlbums.error()
    )
      untrack(deferredAlbums.appendScroll);
  });
  if (props.navigation && props.baseAlbums === undefined) {
    const viewportPosition = () =>
      deferred().position() ?? {
        key: JSON.stringify([
          props.section,
          props.reverse,
          props.coverFlow,
          props.artistView,
          props.filters,
        ]),
        offset: 0,
      };
    onCleanup(
      props.navigation.bindCatalogueViewport({
        capture: () => {
          const position = viewportPosition();
          const shell = results?.closest<HTMLElement>("main");
          const viewport = navigationViewport(shell ?? null);
          const row =
            results && shell && viewport
              ? alignedCatalogueRow(results, shell, viewport, rowSelector())
              : undefined;
          const target = activeRequest()?.target;
          if (target && !landing() && (deferred().pending() || deferred().current()?.more))
            return { ...position, letter: target.letter, alignLetter: true };
          return row ? { ...position, reference: rowReference(row) } : position;
        },
        align: (saved) => {
          if (saved.key !== viewportPosition().key) return;
          const page = deferred().current();
          const reference = saved.reference ?? page?.landing[0];
          const row = reference ? rowFor(reference) : undefined;
          if (row) {
            scrollToAlbum(row);
            return true;
          }
          if (
            scrollComposers() &&
            !deferredAlbums.pending() &&
            page?.more &&
            !deferredAlbums.error()
          )
            deferredAlbums.appendScroll();
          return deferred().error() || (page && !deferred().pending() && !page.more)
            ? undefined
            : false;
        },
      }),
    );
  }
  const jump = (letter: string) => {
    if (jumpIndexed(letter)) return false;
    const ordered = artistView() ? artists() : albums();
    const at = ordered.findIndex((row) => alphabetInitials().get(row.reference) === letter);
    if (at < 0) return false;
    if (renderInBatches()) setDisplayed((limit) => Math.max(limit, at + 1));
    const node = rowFor(ordered[at]!.reference);
    if (node) scrollToAlbum(node);
    return !!node;
  };

  return (
    <section
      class="page library-page"
      classList={{
        "country-library": props.section === "countries",
        "artist-featured-library":
          props.section === "artists" && props.artistView === "discography",
      }}
      aria-label={props.label ?? t("Catalogue")}
    >
      <div
        classList={{
          "country-layout": props.section === "countries",
          "album-alphabet-layout": hasAlphabet(),
        }}
      >
        <Show when={hasAlphabet()}>
          <AlphabetRail
            content={() => results}
            rowSelector={rowSelector()}
            rowInitial={(row) => alphabetInitials().get(rowReference(row))}
            landing={landing}
            landingNode={rowFor}
            label={
              props.section === "artists"
                ? t("Index alphabétique des artistes")
                : props.section === "composers"
                  ? t("Index alphabétique des compositeurs")
                  : t("Index alphabétique des albums")
            }
            available={available()}
            onSelect={jump}
          />
        </Show>
        <Show when={props.section === "countries" && !countryNeedsConnection()}>
          <CountryExplorer
            artists={countryOrigins()}
            selected={countries()}
            onSelect={setCountry}
          />
        </Show>
        <div
          class="library-results"
          ref={(element) => {
            results = element;
          }}
          data-navigation-scroll={
            props.section === "artists" && props.artistView === "discography" ? "" : undefined
          }
        >
          <Feedback error persistent message={listening.error()} />
          <Feedback error persistent message={deferred().current()?.error || deferred().error()} />
          <Feedback error persistent message={facets.current()?.error || facets.error()} />
          <Show when={countryNeedsConnection()}>
            <Show
              when={library.restoringSessions() || library.busy()}
              fallback={<LibraryConnectionPrompt />}
            >
              <PageLoader deferred />
            </Show>
          </Show>
          <Show when={cataloguePending() && !(props.coverFlow && deferredAlbums.pageDuringJump())}>
            <PageLoader deferred />
          </Show>
          <Show
            when={
              props.section === "boxsets" &&
              library.albums().some((album) => album.discCount === undefined)
            }
          >
            <p class="notice">
              {t(
                "Mettez à jour et redémarrez Aède, puis synchronisez Phémios pour afficher tous les coffrets.",
              )}
            </p>
          </Show>
          <Show when={props.section === "composers"}>
            <Show when={library.albums().some((album) => album.composers === undefined)}>
              <p class="notice">
                {t(
                  "Le moteur Aède utilisé ne fournit pas encore les compositeurs. Mettez-le à jour et redémarrez-le, puis synchronisez Phémios.",
                )}
              </p>
            </Show>
          </Show>
          <Show when={props.section === "genres"}>
            <ChoiceChips
              label={t("Genres")}
              selected={genres()}
              onSelect={(value) => setGenre(value ?? undefined)}
              showSingleChoice={genreArtists().some(
                (artist) => !artist.genre && !artist.genres?.some(Boolean),
              )}
              choices={[
                ...new Set([
                  ...genreArtists()
                    .filter((row) => !deferredAlbums.active() || cachedOnly(row.reference))
                    .flatMap((item) => item.genres ?? [item.genre]),
                  ...(facets.current()?.keys ?? []),
                ]),
              ]
                .filter((value): value is string => !!value)
                .map((value) => ({ id: value, label: value }))}
            />
          </Show>
          <Show
            when={
              (!countryNeedsConnection() && !cataloguePending() && !catalogueUnavailable()) ||
              (props.coverFlow && !!deferredAlbums.pageDuringJump())
            }
          >
            <Show
              when={artistView()}
              fallback={
                <Show
                  when={supportsCoverFlow(props.section) && props.coverFlow}
                  fallback={
                    <>
                      <AlbumGrid
                        albums={
                          typeof IntersectionObserver === "function" ? displayedAlbums() : albums()
                        }
                        withFavourite
                        composerCredit={(album) => composerCredits()?.get(album.reference)}
                        visibleArtwork={deferredAlbums.active() || props.baseAlbums !== undefined}
                        unplayed={unplayed}
                        coverSize={props.coverSize}
                        reverse={props.reverse}
                        emptyIcon={sectionIcon(props.section)}
                      />
                      <Show when={renderInBatches() && displayed() < albums().length}>
                        <div
                          ref={(node) => {
                            setAlbumTail(node);
                            onCleanup(() => setAlbumTail(undefined));
                          }}
                          aria-hidden="true"
                          style={{ height: "1px" }}
                        />
                      </Show>
                    </>
                  }
                >
                  <CoverFlow
                    albums={albums()}
                    withFavourite
                    visibleArtwork={deferredAlbums.active() || props.baseAlbums !== undefined}
                    unplayed={unplayed}
                    position={props.coverPosition}
                    complete={
                      !deferredAlbums.loading() &&
                      (!scrollComposers() || !deferredAlbums.current()?.more)
                    }
                    reverse={props.reverse}
                    years={props.chronological}
                    showAlphabet={!props.chronological}
                    alphabetTitle={alphabetTitle}
                    alphabetInitial={browseInitial}
                    availableLetters={available()}
                    busy={deferredAlbums.loading()}
                    onLetter={jumpIndexed}
                    landing={landing}
                    caption={
                      props.section === "composers"
                        ? (album) =>
                            t("Compositeur : {0}", composerNames()?.get(album.reference) ?? "")
                        : undefined
                    }
                  />
                </Show>
              }
            >
              <Show
                when={props.section === "artists"}
                fallback={
                  <div class="album-grid">
                    <For each={artistRows.keys()}>
                      {(reference) => {
                        const artist = artistRows.row(reference);
                        const releases = createMemo(
                          () => index().albumsByArtist.get(reference) ?? [],
                        );
                        const selection = createMemo(() =>
                          artistCardSelection(artist(), releases()),
                        );
                        const coverImage = () => {
                          const cover = artist().coverRelease;
                          return cover ? library.image(cover, "cover") : undefined;
                        };
                        return (
                          <AlbumCardView
                            href={`#/artist/${encodeURIComponent(reference)}`}
                            artistReference={reference}
                            title={artist().name}
                            year=""
                            source={<SourceBadge reference={reference} />}
                            metadata={
                              <>
                                <small>
                                  {[
                                    artist().genre,
                                    countryName(artist().countryCode, artist().country),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </small>
                                <small>
                                  <AlbumCount
                                    value={
                                      deferredArtists.active() && !cachedOnly(reference)
                                        ? (artist().releaseRefs?.length ?? 0)
                                        : releases().length
                                    }
                                  />
                                </small>
                              </>
                            }
                            artwork={
                              <Show
                                when={artistThumbnailImage((type) =>
                                  library.image(reference, type),
                                )}
                                fallback={
                                  <Show
                                    when={selection().cover}
                                    fallback={
                                      <Show
                                        when={coverImage()}
                                        fallback={
                                          <div
                                            class="artwork missing-art"
                                            aria-label={t("Pas de pochette disponible")}
                                          >
                                            ♪
                                          </div>
                                        }
                                      >
                                        {(url) => (
                                          <div class="artwork real-art">
                                            <img
                                              src={url()}
                                              alt={t("Pochette : {0}", artist().name)}
                                            />
                                          </div>
                                        )}
                                      </Show>
                                    }
                                  >
                                    {(album) => <Artwork album={album()} />}
                                  </Show>
                                }
                              >
                                {(url) => (
                                  <div class="artwork real-art">
                                    <img src={url()} alt={t("Portrait de {0}", artist().name)} />
                                  </div>
                                )}
                              </Show>
                            }
                            actions={
                              <CoverPlay
                                reference={selection().reference}
                                title={selection().title}
                                withFavourite
                              />
                            }
                          />
                        );
                      }}
                    </For>
                  </div>
                }
              >
                <ArtistGallery
                  artists={artists()}
                  view={props.artistView}
                  albumOrder={tools.value().artistAlbumOrder}
                  separateEditions={tools.value().artistEditionView === "separate"}
                />
              </Show>
              <Show when={!artists().length}>
                <EmptyState icon={sectionIcon(props.section)}>
                  {t("Aucun artiste dans cette sélection.")}{" "}
                </EmptyState>
              </Show>
            </Show>
          </Show>
          <Show
            when={
              scrollComposers() &&
              (deferredAlbums.error() || (!props.coverFlow && deferredAlbums.current()?.more))
            }
          >
            <CatalogueTail
              busy={deferredAlbums.pending()}
              prefetch={
                (deferredAlbums.current()?.resultCount ?? Infinity) <= CATALOGUE_PREFETCH_LIMIT
              }
              error={deferredAlbums.error()}
              onMore={deferredAlbums.appendScroll}
              onRetry={deferredAlbums.retryScroll}
            />
          </Show>
          <Show
            when={
              !continuousBrowse() &&
              !scrollComposers() &&
              deferred().active() &&
              (deferred().offset() || deferred().current()?.more)
            }
          >
            <Pagination
              offset={deferred().offset()}
              size={CATALOGUE_PAGE_SIZE}
              count={deferred().current()?.items.length ?? 0}
              more={deferred().current()?.more ?? false}
              {...(deferred().current()?.total === undefined
                ? {}
                : { total: deferred().current()!.total! })}
              busy={deferred().loading()}
              onOffset={deferred().setOffset}
            />
          </Show>
          <Show when={library.demo}>
            <p class="demo-note">
              {t(
                "Données et visuels fictifs. La recherche porte sur les champs de ce catalogue ; la recherche globale d’Aède reste à raccorder.",
              )}{" "}
            </p>
          </Show>
        </div>
      </div>
    </section>
  );
}
