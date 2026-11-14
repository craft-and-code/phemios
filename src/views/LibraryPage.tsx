import { createKeyedRows } from "../library/keyed-rows";
import { createCatalogueFacets } from "../library/catalogue-facets";
import { Pagination } from "../components/Pagination";
import { PageLoader } from "../components/PageLoader";
import {
  CATALOGUE_PAGE_SIZE,
  catalogueFilters,
  createDemandCatalogue,
} from "../library/demand-catalogue";
import { referenceSource } from "../library/sources";
import { annotateAlbum } from "../library/album-annotation";
import { scrollToAlbum } from "../library/alphabet";
import { AlphabetRail } from "../components/AlphabetRail";
import { albumInitial, alphabetVisible, albumAlphabetTitle } from "../library/alphabet";
import { createToolPreferences } from "../library/tool-preferences";
import { catalogAlbumsForView } from "../library/filtering";
import { webEnabled } from "../web/runtime";
import { composerAlbumOrder, composerAlbumNames } from "../library/composers";
import { supportsCoverFlow } from "../navigation/catalog-presentation";
import { AlbumCount } from "../components/AlbumCount";
import { ArtistGallery } from "../components/ArtistGallery";
import type { ArtistView } from "../library/tool-preferences";
import { createAlbumListening } from "../library/album-listening";
import { Feedback } from "../components/Feedback";
import { ChoiceChips } from "../components/ChoiceChips";
import type { CoverPosition } from "../visualizer/cover-position";
import { CoverFlow } from "../components/CoverFlow";
import { EmptyState } from "../components/EmptyState";
import { locale } from "../i18n";
import { t, countryName } from "../i18n";
import { SourceBadge } from "../components/SourceBadge";
import { createEffect, createMemo, onCleanup, For, Show } from "solid-js";
import { CountryExplorer } from "../components/CountryExplorer";
import { AlbumGrid } from "../components/AlbumGrid";
import { CoverPlay } from "../components/CoverPlay";
import { Artwork } from "../components/Artwork";
import { useLibrary } from "../library/context";
import { browseArtists, selectCountries } from "../library/selection";
import { catalogIndex, artistCardSelection } from "../library/index";
import { filterAlbums, filterArtists, normalizeName, selectedGenres } from "../library/filtering";
import type { Album, Filters } from "../library/types";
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
  coverFlow?: boolean;
  coverSize?: number;
  coverPosition: CoverPosition;
  baseAlbums?: readonly Album[] | undefined;
  label?: string | undefined;
  onDemandCount?: (count: number | undefined) => void;
}
/** Shared rendering keeps an admitted collection inside the same album presentations. */
export function LibraryPage(props: LibraryPageProps) {
  const library = useLibrary();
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
  const deferredAlbums = createDemandCatalogue("albums", () =>
    props.baseAlbums === undefined &&
    ["albums", "compilations", "boxsets", "composers"].includes(props.section)
      ? {
          query: {
            ...catalogueFilters(props.filters, props.reverse, props.now),
            ...(props.section === "compilations" ? { compilation: "true" } : {}),
            ...(props.section === "boxsets" ? { boxset: "true" } : {}),
            ...(props.section === "composers" ? { view: "composers" } : {}),
          },
          ...(props.section === "composers" && props.filters.composers
            ? { composers: props.filters.composers }
            : {}),
        }
      : false,
  );
  const deferredArtists = createDemandCatalogue("artists", () =>
    artistCatalog(props.section)
      ? {
          query: {
            ...catalogueFilters(props.filters, props.reverse),
            ...(props.section === "artists" ? { view: "artists" } : {}),
            ...(props.section === "countries"
              ? {
                  view: "countries",
                  countries: JSON.stringify((props.filters.countries ?? []).map(countryKey)),
                }
              : {}),
            ...(props.section === "genres"
              ? {
                  view: "genres",
                  genres: JSON.stringify(selectedGenres(props.filters)),
                }
              : {}),
          },
        }
      : false,
  );
  const deferred = () => (artistCatalog(props.section) ? deferredArtists : deferredAlbums);
  onCleanup(() => props.onDemandCount?.(undefined));
  const cachedOnly = (reference: string) =>
    !library.publicSnapshot(referenceSource(reference))?.catalogueOnDemand;

  const listening = createAlbumListening({
    enabled: () => !webEnabled() && !library.demo && albumListeningCatalog(props.section),
    session: (source) => (source === "local" ? library.localSession() : library.serverSession()),
    checkpoint: () => {
      const state = library.player.state();
      const catalog = (["local", "server"] as const)
        .map((source) => {
          const snapshot = library.publicSnapshot(source);
          return `${snapshot?.scannedAt ?? 0}:${snapshot?.cachedAt ?? ""}:${snapshot?.albums.length ?? 0}:${snapshot?.tracks?.length ?? 0}`;
        })
        .join("|");
      return `${catalog}:${state.queue_id}:${state.index}:${state.reference}:${state.history_confirmed}`;
    },
  });
  const unplayed = (album: Album) =>
    albumListeningCatalog(props.section) && listening.completed(album.reference) === false;
  const index = createMemo(() => catalogIndex(library.artists(), library.albums()));
  const principals = createMemo(() => browseArtists(library.artists(), library.albums()));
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
  const artists = createMemo(() => {
    const matched = filterArtists(
      deferredArtists.active()
        ? principals().filter((artist) => cachedOnly(artist.reference))
        : principals(),
      library.albums(),
      props.filters,
    );
    return [...matched, ...(deferredArtists.current()?.items ?? [])].sort(
      (a, b) => compare(a.sortName || a.name, b.sortName || b.name) || compare(a.name, b.name),
    );
  });
  const artistRows = createKeyedRows(artists, (artist) => artist.reference);
  const catalogueAlbums = createMemo(() => catalogAlbumsForView(baseAlbums(), props.section));
  const albums = createMemo(() => {
    const matched = filterAlbums(
      deferredAlbums.active()
        ? catalogueAlbums().filter((album) => cachedOnly(album.reference))
        : catalogueAlbums(),
      library.artists(),
      props.filters,
      props.now,
    );
    for (const album of deferredAlbums.current()?.items ?? [])
      matched.push(annotateAlbum(album, library.annotations[album.reference]));
    return props.section === "composers"
      ? composerAlbumOrder(matched, library.artists(), props.filters.composers, props.reverse)
      : [...matched].sort((a, b) => compare(a.title, b.title));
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
  const artistView = () => artistCatalog(props.section);
  createEffect(() => {
    const page = deferred().current();
    if (!page) return props.onDemandCount?.(undefined);
    const cached = (artistCatalog(props.section) ? artists() : albums()).filter((row) =>
      cachedOnly(row.reference),
    ).length;
    props.onDemandCount?.(page.resultCount + cached);
  });
  const tools = createToolPreferences();
  let results: HTMLDivElement | undefined;
  const hasAlphabet = () =>
    !deferred().active() &&
    alphabetVisible(
      props.section === "artists" ? principals().length : baseAlbums().length,
      props.section === "artists"
        ? tools.value().artistAlphabetThreshold
        : tools.value().albumAlphabetThreshold,
      !!props.coverFlow,
      props.section,
    );
  const alphabetTitle = (album: Album) => albumAlphabetTitle(props.section, album, composerNames());
  const jump = (letter: string) => {
    if (props.section === "artists") {
      const artist = artists().find((row) => albumInitial(row.sortName || row.name) === letter);
      const node = Array.from(
        results?.querySelectorAll<HTMLElement>("[data-artist-reference]") ?? [],
      ).find((node) => node.dataset.artistReference === artist?.reference);
      if (node) scrollToAlbum(node);
      return;
    }
    const album = albums().find((row) => albumInitial(alphabetTitle(row)) === letter);
    if (!album) return;
    const node = Array.from(
      results?.querySelectorAll<HTMLElement>("[data-album-reference]") ?? [],
    ).find((node) => node.dataset.albumReference === album.reference);
    if (node) scrollToAlbum(node);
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
            label={
              props.section === "artists"
                ? t("Index alphabétique des artistes")
                : props.section === "composers"
                  ? t("Index alphabétique des compositeurs")
                  : t("Index alphabétique des albums")
            }
            available={[
              ...new Set(
                props.section === "artists"
                  ? artists().map((row) => albumInitial(row.sortName || row.name))
                  : albums().map((row) => albumInitial(alphabetTitle(row))),
              ),
            ]}
            onSelect={jump}
          />
        </Show>
        <Show when={props.section === "countries"}>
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
          <Show when={deferred().active() && deferred().loading() && !deferred().current()}>
            <PageLoader />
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
              showSingleChoice={principals().some(
                (artist) => !artist.genre && !artist.genres?.some(Boolean),
              )}
              choices={[
                ...new Set([
                  ...principals()
                    .filter((row) => !deferredArtists.active() || cachedOnly(row.reference))
                    .flatMap((item) => item.genres ?? [item.genre]),
                  ...(facets.current()?.keys ?? []),
                ]),
              ]
                .filter((value): value is string => !!value)
                .map((value) => ({ id: value, label: value }))}
            />
          </Show>
          <Show
            when={artistView()}
            fallback={
              <Show
                when={supportsCoverFlow(props.section) && props.coverFlow}
                fallback={
                  <AlbumGrid
                    albums={albums()}
                    compact={props.compact}
                    unplayed={unplayed}
                    coverSize={props.coverSize}
                    reverse={props.reverse}
                    emptyIcon={sectionIcon(props.section)}
                  />
                }
              >
                <CoverFlow
                  albums={albums()}
                  unplayed={unplayed}
                  position={props.coverPosition}
                  reverse={props.reverse}
                  alphabetTitle={alphabetTitle}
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
                <ul class="artist-grid">
                  <For each={artistRows.keys()}>
                    {(reference) => {
                      const artist = artistRows.row(reference);
                      const releases = createMemo(
                        () => index().albumsByArtist.get(reference) ?? [],
                      );
                      const selection = createMemo(() => artistCardSelection(artist(), releases()));
                      const coverImage = () => {
                        const cover = artist().coverRelease;
                        return cover ? library.image(cover, "cover") : undefined;
                      };
                      return (
                        <li>
                          <div class="artist-card">
                            <div class="artist-cover">
                              <a
                                class="artist-cover-link"
                                href={`#/artist/${encodeURIComponent(reference)}`}
                              >
                                <Show
                                  when={library.image(reference, "portrait")}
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
                              </a>
                              <CoverPlay
                                reference={selection().reference}
                                title={selection().title}
                              />
                            </div>
                            <a
                              class="artist-card-link"
                              href={`#/artist/${encodeURIComponent(reference)}`}
                            >
                              <div>
                                <h2>
                                  {artist().name} <SourceBadge reference={reference} />
                                </h2>
                                <p>
                                  {artist().genre} ·{" "}
                                  {countryName(artist().countryCode, artist().country)}
                                </p>
                                <small>
                                  <AlbumCount
                                    value={
                                      deferredArtists.active() && !cachedOnly(reference)
                                        ? (artist().releaseRefs?.length ?? 0)
                                        : releases().length
                                    }
                                  />
                                </small>
                              </div>
                            </a>
                            <CoverPlay
                              class="artist-list-play"
                              append
                              reference={selection().reference}
                              title={selection().title}
                            />
                          </div>
                        </li>
                      );
                    }}
                  </For>
                </ul>
              }
            >
              <ArtistGallery artists={artists()} view={props.artistView} />
            </Show>
            <Show when={!artists().length}>
              <EmptyState icon={sectionIcon(props.section)}>
                {t("Aucun artiste dans cette sélection.")}{" "}
              </EmptyState>
            </Show>
          </Show>
          <Show when={deferred().active() && (deferred().offset() || deferred().current()?.more)}>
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
