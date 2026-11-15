import { Pagination } from "../components/Pagination";
import { CATALOGUE_PAGE_SIZE, createDemandCatalogue } from "../library/demand-catalogue";
import { ArtistRelationsView } from "../components/CatalogueRelations";
import { parseArtistRelations } from "../library/catalogue-relations";
import { createCatalogDetail } from "../library/catalog-detail";
import { referenceSource } from "../library/sources";
import { ArtistHero } from "../components/ArtistHero";
import { createArtistGallery } from "./ArtistGallery";
import { ArtistSlideshow } from "../components/ArtistSlideshow";
import { ArtistOverview } from "../components/ArtistOverview";
import { PublicationSections } from "../components/PublicationSections";
import { ArtistContributionTracks } from "../components/ArtistContributionTracks";
import { ArtistContributions } from "../components/ArtistContributions";
import { ReleaseTypeFilter } from "../components/ReleaseTypeFilter";
import type { ReleaseCategory } from "../library/release-types";
import { ArtistPlaybackSummary } from "../components/ArtistPlaybackSummary";
import { bundledAsset } from "../bundled-assets";
import { BiographyLanguageNotice } from "../components/BiographyLanguageNotice";
import { createAccountSavedArticles } from "../encyclopedia/account-saved";
import { articleRetained } from "../encyclopedia/saved";
import { BiographyMore } from "../components/BiographyMore";
import type { BiographyNavigation } from "../library/biography-navigation";
import type { WikipediaArticle } from "../encyclopedia/wikipedia";

import { ArtistBiography } from "../components/ArtistBiography";
import { createBiographyReading } from "../library/biography-reading-state";
import {
  downloadEncyclopedia,
  readArticleState,
  updateArticleState,
  readEncyclopediaTitle,
  readCachedBiography,
  hasWebServices,
  requestAede,
} from "../platform/desktop";
import { PageLoader } from "../components/PageLoader";
import { Feedback } from "../components/Feedback";
import { AlbumCount } from "../components/AlbumCount";
import { createArtistDiscographyRead } from "../library/artist-discography-read";
import { artistDiscography } from "../library/artist-catalogue";
import { createToolPreferences } from "../library/tool-preferences";
import { BiographyText } from "../components/BiographyText";
import { MissingAlbumsStatus } from "../components/MissingAlbumsStatus";
import { SourceBadge } from "../components/SourceBadge";
import { t } from "../i18n";
import { AnnotationPanel } from "../components/AnnotationPanel";
import { ArtistDisplayNames } from "../components/ArtistDisplayNames";
import { ArtistMetadataSection } from "../components/ArtistMetadataSection";
import { CatalogueProvenance } from "../components/CatalogueEvidence";
import { ContributorPortrait } from "./ContributorPortrait";
import {
  createMemo,
  createEffect,
  createSignal,
  on,
  onCleanup,
  untrack,
  For,
  Show,
} from "solid-js";
import { PlayingBars } from "../components/PlayingBars";
import { AlbumGrid } from "../components/AlbumGrid";
import { useLibrary } from "../library/context";
import { sourceLink } from "../library/server";
import type { Artist } from "../library/types";
/** Present local editions and contributions without inventing a principal credit. */
export function ArtistPage(props: {
  artist: Artist;
  compact: boolean;
  onBiographyNavigation: BiographyNavigation;
  retainedBiography?: WikipediaArticle | undefined;
  onRetainBiography: (article: WikipediaArticle | undefined) => void;
  onGenres: (genres: readonly string[]) => void;
  onYear: (year: number) => void;
  onCountry: (country: string) => void;
}) {
  const library = useLibrary();
  const relations = createCatalogDetail(
    () => props.artist.reference,
    () => library.sessionFor(props.artist.reference),
    async (ref, owner) =>
      parseArtistRelations(
        await requestAede("/api/v1/artist", { ref }, "GET", null, referenceSource(ref), owner),
        ref,
      ),
  );
  const editableNames = () =>
    relations.current()?.displayEditable === true &&
    library.sessionFor(props.artist.reference)?.account.role === "admin" &&
    !library.demo;
  const displayNames = () => {
    const value = relations.current()?.display;
    return value && (editableNames() || value.sort_name || value.aliases.length)
      ? value
      : undefined;
  };
  const biography = createBiographyReading(
    () => props.artist,
    readEncyclopediaTitle,
    readCachedBiography,
    props.retainedBiography,
  );
  createEffect(() => {
    const article = biography.reading();
    untrack(() => props.onRetainBiography(article));
    props.onBiographyNavigation(
      article ? { label: props.artist.name, back: biography.back } : undefined,
    );
  });
  createEffect(
    on(
      () => !!biography.reading(),
      (reading) => {
        if (reading) document.getElementById("content")?.scrollTo({ top: 0 });
      },
      { defer: true },
    ),
  );
  onCleanup(() => props.onBiographyNavigation(undefined));
  const photos = createMemo(() => [
    ...new Set(
      ["portrait", "background", "banner"]
        .map((kind) =>
          library.image(props.artist.reference, kind as "portrait" | "background" | "banner"),
        )
        .filter((url): url is string => !!url),
    ),
  ]);
  const preferences = createToolPreferences();
  const grouped = () => preferences.value().artistPublicationView === "sections";
  const [releaseCategory, setReleaseCategory] = createSignal<ReleaseCategory>();
  const [gallery, setGallery] = createSignal(false);
  const banner = () =>
    library.demo && props.artist.artwork
      ? bundledAsset("demo/landscape.svg")
      : library.image(props.artist.reference, "banner");
  const background = () =>
    library.demo && props.artist.artwork
      ? bundledAsset("demo/landscape.svg")
      : library.image(props.artist.reference, "background");
  createEffect(() => {
    const { reference, media } = props.artist;
    if (library.demo || !library.sessionFor(reference) || biography.reading()) return;
    const kinds = (["banner", "background"] as const).filter((kind) => media?.[kind]);
    if (kinds.length) onCleanup(untrack(() => library.prioritizeVisibleArtwork(reference, kinds)));
  });
  const galleryImages = createMemo(() => {
    const ref = props.artist.reference;
    const images = [
      { id: "banner", title: t("Bannière"), url: banner() },
      { id: "background", title: t("Arrière-plan"), url: background() },
      { id: "portrait", title: t("Portrait"), url: library.image(ref, "portrait") },
      ...library
        .albums()
        .filter((album) => album.artist === ref)
        .slice(0, 200)
        .map((album) => ({
          id: album.reference,
          title: album.title,
          url: library.image(album.reference, "cover"),
        })),
    ];
    const seen = new Set<string>();
    return images.flatMap(({ id, title, url }) => {
      if (!url || seen.has(url)) return [];
      seen.add(url);
      return [{ id, title, url }];
    });
  });
  const folderGallery = createArtistGallery({
    get reference() {
      return props.artist.reference;
    },
    get resident() {
      return galleryImages();
    },
  });
  const selectedCategory = () => (grouped() ? undefined : releaseCategory());
  const discography = createArtistDiscographyRead(
    () => props.artist.reference,
    selectedCategory,
    () => setReleaseCategory(undefined),
  );
  const deferred = createDemandCatalogue("albums", () =>
    discography.unsupported()
      ? {
          source: referenceSource(props.artist.reference),
          query: { artist: props.artist.reference },
        }
      : false,
  );
  const catalogue = createMemo(() => {
    const summary = discography.summary();
    const artist = summary
      ? { ...props.artist, principalReleaseCount: summary.principal ? 1 : 0 }
      : props.artist;
    return artistDiscography(
      artist,
      discography.active()
        ? [...(discography.selected()?.items ?? []), ...(discography.contributions()?.items ?? [])]
        : deferred.active()
          ? (deferred.current()?.items ?? [])
          : library.albums(),
      library.missing.rows(),
      preferences.value().showMissingAlbums,
      selectedCategory(),
    );
  });
  const albums = () => catalogue().featured;
  createEffect(() => {
    const category = selectedCategory();
    if (
      category &&
      !discography.indexed() &&
      !albums().some((album) => (album.releaseCategory ?? "unknown") === category)
    )
      setReleaseCategory(undefined);
  });
  const counts = () => discography.summary()?.counts;
  const showCategories = () =>
    !grouped() &&
    !deferred.active() &&
    (counts() !== undefined ||
      (!discography.indexed() && !discography.active() && albums().length > 0));
  const publicationFilter = () => (
    <Show when={showCategories()}>
      <ReleaseTypeFilter
        albums={albums()}
        totals={counts()}
        value={releaseCategory()}
        onChange={setReleaseCategory}
      />
    </Show>
  );
  const selectedTotal = () => {
    const categories = counts();
    if (!categories) return;
    const selected = selectedCategory();
    return selected
      ? (categories[selected] ?? 0)
      : Object.values(categories).reduce((total, count) => total + count, 0);
  };
  const hasPrimaryPages = () =>
    discography.offset() > 0 || (selectedTotal() ?? 0) > CATALOGUE_PAGE_SIZE;
  const primaryPager = () => (
    <Show when={hasPrimaryPages()}>
      <Pagination
        offset={discography.offset()}
        size={CATALOGUE_PAGE_SIZE}
        total={selectedTotal() ?? 0}
        count={discography.selected()?.items.length ?? 0}
        busy={discography.loading()}
        onOffset={discography.setOffset}
      />
    </Show>
  );
  createEffect(
    on(
      () => props.artist.reference,
      () => {
        setReleaseCategory(undefined);
        setGallery(false);
      },
    ),
  );

  const participations = () =>
    catalogue().credited ? catalogue().selected : catalogue().participations;
  return (
    <Show
      when={biography.reading()}
      fallback={
        <article class="artist-page">
          <ArtistHero banner={banner()}>
            <div>
              <p class="eyebrow">{t("ARTISTE")}</p>
              <div class="detail-title">
                <h1>{props.artist.name}</h1>
                <SourceBadge reference={props.artist.reference} />
              </div>
              <p>
                <For each={props.artist.genres ?? (props.artist.genre ? [props.artist.genre] : [])}>
                  {(genre, index) => (
                    <>
                      <Show when={index()}> · </Show>
                      <button class="metadata-link" onClick={() => props.onGenres([genre])}>
                        {genre}
                      </button>
                    </>
                  )}
                </For>
              </p>
            </div>
          </ArtistHero>
          <Show when={gallery()}>
            <ArtistSlideshow
              title={props.artist.name}
              slides={folderGallery.slides()}
              loading={folderGallery.loading()}
              message={folderGallery.message()}
              durationMs={preferences.value().artistSlideshowSeconds * 1000}
              onClose={() => setGallery(false)}
            />
          </Show>
          <div class="artist-body">
            <Show when={background()}>
              {(url) => (
                <div
                  class="artist-backdrop"
                  aria-hidden="true"
                  style={{
                    "background-image": `linear-gradient(#11121383,#111213bf),url("${url()}")`,
                  }}
                />
              )}
            </Show>
            <div class="page artist-content">
              <ArtistOverview
                activity={props.artist.activity}
                country={props.artist.country}
                countryCode={props.artist.countryCode}
                onCountry={props.onCountry}
                actions={{
                  reference: props.artist.reference,
                  showImages: () => setGallery(true),
                  imagesAvailable: folderGallery.canOpen(),
                  imagesLoading: folderGallery.loading(),
                }}
              >
                <Show
                  when={props.artist.biography?.trim() || biography.target() || biography.error()}
                >
                  <section class="biography">
                    <h2>{t("Biographie")}</h2>
                    <BiographyLanguageNotice language={props.artist.biographyCredit?.lang} />
                    <p>
                      <BiographyText
                        onYear={props.onYear}
                        onGenre={(genre) => props.onGenres([genre])}
                        reference={props.artist.reference}
                        text={props.artist.biography ?? ""}
                      />
                      <Show when={biography.target()}>
                        <BiographyMore
                          busy={biography.busy()}
                          disabled={!hasWebServices()}
                          onOpen={() => {
                            if (hasWebServices()) void biography.open();
                          }}
                        />
                      </Show>
                    </p>
                    <Show when={props.artist.biographyCredit}>
                      {(credit) => (
                        <small>
                          <Show when={sourceLink(credit().url)} fallback={credit().url}>
                            {(url) => (
                              <a href={url()} target="_blank" rel="noreferrer">
                                {t("Source de la biographie")}{" "}
                              </a>
                            )}
                          </Show>{" "}
                          · {credit().lang} · {credit().licence}
                        </small>
                      )}
                    </Show>

                    <Feedback error message={biography.error()} onClose={biography.clearError} />
                    <Show when={library.demo}>
                      <small>{t("Texte fictif pour l’aperçu.")}</small>
                    </Show>
                  </section>
                </Show>
                <Feedback error message={relations.error()} />
                <Show when={relations.current()}>
                  {(data) => <ArtistRelationsView relations={data()} />}
                </Show>
              </ArtistOverview>
              <Show
                when={
                  library.player.current()?.album?.artist === props.artist.reference &&
                  ["playing", "paused"].includes(library.player.state().status)
                }
              >
                <ArtistPlaybackSummary
                  reference={library.player.current()?.reference ?? ""}
                  number={library.player.current()?.number}
                  title={library.player.current()?.title ?? ""}
                  album={library.player.current()?.album?.title ?? ""}
                  paused={library.player.state().status === "paused"}
                  bars={<PlayingBars reference={library.player.current()?.reference ?? ""} />}
                />
              </Show>
              <Show
                when={
                  discography.pendingCapability() ||
                  (discography.loading() && !discography.selected()) ||
                  (deferred.active() && !deferred.current() && !deferred.error())
                }
              >
                <PageLoader inline />
              </Show>
              <Show
                when={
                  !catalogue().credited &&
                  (albums().length ||
                    catalogue().showMissing ||
                    Object.keys(counts() ?? {}).length > 0)
                }
              >
                <div class="section-heading">
                  <h2>{t("Discographie")}</h2>
                  <span role="status">
                    <AlbumCount value={selectedTotal() ?? catalogue().selected.length} />{" "}
                    {t("dans la sélection")}
                  </span>
                </div>
                {publicationFilter()}
                <Show when={catalogue().editions.length || catalogue().missing.length}>
                  <PublicationSections
                    grouped={grouped()}
                    albums={catalogue().editions}
                    missing={catalogue().missing}
                    totals={counts()}
                  >
                    {(rows, missing) => (
                      <AlbumGrid
                        compact={props.compact}
                        albums={rows}
                        missing={missing}
                        chronological
                        visibleArtwork
                      />
                    )}
                  </PublicationSections>
                </Show>
                <Show when={catalogue().showMissing}>
                  <MissingAlbumsStatus artist={props.artist.reference} />
                </Show>
                {primaryPager()}
              </Show>
              <Show
                when={
                  deferred.active() || albums().some((album) => album.releaseCategory === undefined)
                }
              >
                <p class="notice">
                  {t(
                    "Mettez à jour et redémarrez Aède, puis synchronisez Phémios pour afficher les types de publication.",
                  )}
                </p>
              </Show>
              <Feedback
                error
                persistent
                message={discography.error() || deferred.current()?.error || deferred.error()}
              />
              <Show when={deferred.active() && (deferred.offset() || deferred.current()?.more)}>
                <Pagination
                  offset={deferred.offset()}
                  size={CATALOGUE_PAGE_SIZE}
                  count={deferred.current()?.items.length ?? 0}
                  more={deferred.current()?.more ?? false}
                  busy={deferred.loading()}
                  onOffset={deferred.setOffset}
                />
              </Show>
              <ArtistContributions
                participations={participations()}
                concerts={catalogue().concerts}
                tracks={(album) => (
                  <ArtistContributionTracks
                    album={album.reference}
                    artist={props.artist.reference}
                  />
                )}
                compilations={catalogue().compilations}
                artists={library.artists()}
                filters={catalogue().credited && showCategories() ? publicationFilter() : undefined}
                participationPagination={
                  catalogue().credited && hasPrimaryPages() ? primaryPager() : undefined
                }
                participationTotal={catalogue().credited ? selectedTotal() : undefined}
                concertTotal={counts()?.live}
              >
                {(rows, heading, details) => (
                  <PublicationSections
                    grouped={grouped() && !!heading}
                    albums={rows}
                    totals={catalogue().credited ? counts() : undefined}
                  >
                    {(editions) => (
                      <AlbumGrid
                        compact={props.compact}
                        albums={editions}
                        heading={heading}
                        details={details}
                        chronological
                        visibleArtwork
                      />
                    )}
                  </PublicationSections>
                )}
              </ArtistContributions>
              <Show
                when={
                  discography.contributionOffset() > 0 ||
                  (discography.contributions()?.total ?? 0) > CATALOGUE_PAGE_SIZE
                }
              >
                <Pagination
                  offset={discography.contributions()?.offset ?? discography.contributionOffset()}
                  size={CATALOGUE_PAGE_SIZE}
                  total={discography.contributions()?.total ?? 0}
                  count={discography.contributions()?.items.length ?? 0}
                  busy={discography.loading()}
                  onOffset={discography.setContributionOffset}
                />
              </Show>
              <Show when={props.artist.relations?.length}>
                <section class="artist-collaborations">
                  <h2>{t("Collaborations")}</h2>
                  <For each={props.artist.relations}>
                    {(relation) => (
                      <a
                        class="collaboration-link"
                        href={`#/artist/${encodeURIComponent(relation.reference)}`}
                      >
                        {relation.name}
                      </a>
                    )}
                  </For>
                </section>
              </Show>
              <Show when={relations.current()?.portrait}>
                {(portrait) => (
                  <ContributorPortrait
                    reference={props.artist.reference}
                    name={props.artist.name}
                    portrait={portrait()}
                    readOnly
                  />
                )}
              </Show>
              <AnnotationPanel reference={props.artist.reference} kind="artist" />
              <CatalogueProvenance
                reference={props.artist.reference}
                wrap={(hasProvenance, panel) => (
                  <ArtistMetadataSection
                    hasNames={!!displayNames()}
                    hasProvenance={hasProvenance()}
                  >
                    <Show when={displayNames()}>
                      {(display) => (
                        <ArtistDisplayNames
                          reference={props.artist.reference}
                          value={display()}
                          editable={editableNames()}
                          onSaved={() => void relations.refetch()}
                        />
                      )}
                    </Show>
                    {panel}
                  </ArtistMetadataSection>
                )}
              />
            </div>
          </div>
        </article>
      }
    >
      {(article) => {
        const saved = createAccountSavedArticles(
          () => (hasWebServices() ? library.session() : undefined),
          library.source,
          {
            read: readArticleState,
            update: updateArticleState,
          },
        );
        return (
          <ArtistBiography
            article={article()}
            reference={props.artist.reference}
            onSave={(row) => {
              void saved.save(row);
            }}
            saved={articleRetained(article(), saved.rows())}
            saving={saved.pending()}
            saveDisabled={!hasWebServices() || !saved.writable()}
            saveUnavailable={
              !library.session()
                ? t("Connectez-vous pour accéder aux données de votre compte.")
                : undefined
            }
            saveError={saved.error()}
            onDownload={hasWebServices() ? downloadEncyclopedia : undefined}
            renderText={(text, linker) => (
              <BiographyText
                onYear={props.onYear}
                reference={props.artist.reference}
                text={text}
                linker={linker}
                onGenre={(genre) => props.onGenres([genre])}
              />
            )}
            artist={props.artist.name}
            photos={photos()}
            error={biography.error()}
            onDismissError={biography.clearError}
          />
        );
      }}
    </Show>
  );
}
