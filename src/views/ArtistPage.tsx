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
import { createBiographyLinker } from "../library/biography-catalog";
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
import { Feedback } from "../components/Feedback";
import { AlbumCount } from "../components/AlbumCount";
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
import { createMemo, createEffect, createSignal, on, onCleanup, For, Show } from "solid-js";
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
  );
  createEffect(() =>
    props.onBiographyNavigation(
      biography.reading() ? { label: props.artist.name, back: biography.back } : undefined,
    ),
  );
  createEffect(
    on(
      () => !!biography.reading(),
      (reading) => {
        if (reading) document.getElementById("content")?.scrollTo({ top: 0 });
      },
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
  const linker = createBiographyLinker(() => props.artist.reference);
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
  const deferred = createDemandCatalogue("albums", () => ({
    source: referenceSource(props.artist.reference),
    query: { artist: props.artist.reference },
  }));
  const catalogue = createMemo(() =>
    artistDiscography(
      props.artist,
      deferred.active() ? (deferred.current()?.items ?? []) : library.albums(),
      library.missing.rows(),
      preferences.value().showMissingAlbums,
      grouped() ? undefined : releaseCategory(),
    ),
  );
  const albums = () => catalogue().featured;
  createEffect(() => {
    if (!grouped() && releaseCategory() && albums().length && !catalogue().selected.length)
      setReleaseCategory(undefined);
  });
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
                      <button
                        class="metadata-link"
                        onClick={() => props.onGenres(props.artist.genres ?? [props.artist.genre])}
                      >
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
                        linker={linker()}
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
              <Show when={!catalogue().credited && (albums().length || catalogue().showMissing)}>
                <div class="section-heading">
                  <h2>{t("Discographie")}</h2>
                  <span role="status">
                    <AlbumCount value={catalogue().selected.length} /> {t("dans la sélection")}
                  </span>
                </div>
                <Show when={!grouped()}>
                  <ReleaseTypeFilter
                    albums={albums()}
                    value={releaseCategory()}
                    onChange={setReleaseCategory}
                  />
                </Show>
                <Show when={catalogue().editions.length || catalogue().missing.length}>
                  <PublicationSections
                    grouped={grouped()}
                    albums={catalogue().editions}
                    missing={catalogue().missing}
                  >
                    {(rows, missing) => (
                      <AlbumGrid
                        compact={props.compact}
                        albums={rows}
                        missing={missing}
                        chronological
                      />
                    )}
                  </PublicationSections>
                </Show>
                <Show when={catalogue().showMissing}>
                  <MissingAlbumsStatus artist={props.artist.reference} />
                </Show>
              </Show>
              <Show when={albums().some((album) => album.releaseCategory === undefined)}>
                <p class="notice">
                  {t(
                    "Mettez à jour et redémarrez Aède, puis synchronisez Phémios pour afficher les types de publication.",
                  )}
                </p>
              </Show>
              <Feedback error persistent message={deferred.current()?.error || deferred.error()} />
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
                filters={
                  catalogue().credited &&
                  albums().length > 0 && (
                    <Show when={!grouped()}>
                      <ReleaseTypeFilter
                        albums={albums()}
                        value={releaseCategory()}
                        onChange={setReleaseCategory}
                      />
                    </Show>
                  )
                }
              >
                {(rows, heading, details) => (
                  <PublicationSections grouped={grouped() && !!heading} albums={rows}>
                    {(editions) => (
                      <AlbumGrid
                        compact={props.compact}
                        albums={editions}
                        heading={heading}
                        details={details}
                        chronological
                      />
                    )}
                  </PublicationSections>
                )}
              </ArtistContributions>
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
            renderText={(text) => (
              <BiographyText
                onYear={props.onYear}
                reference={props.artist.reference}
                text={text}
                linker={linker()}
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
