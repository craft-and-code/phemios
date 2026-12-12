import { catalogAlbumEditions } from "../library/group-album-editions";
import { Pagination } from "../components/Pagination";
import { CATALOGUE_PAGE_SIZE, createDemandCatalogue } from "../library/demand-catalogue";
import { ArtistRelationDisclosures } from "../components/CatalogueRelations";
import { parseArtistRelations } from "../library/catalogue-relations";
import { createCatalogDetail } from "../library/catalog-detail";
import { referenceSource } from "../library/sources";
import { ArtistHero } from "../components/ArtistHero";
import { createArtistGallery } from "./ArtistGallery";
import type { ApplicationAdmission } from "../library/application-controls";
import { ArtistSlideshow } from "../components/ArtistSlideshow";
import { createArtistReportExport } from "../library/artist-report-export";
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
import {
  bindBiographyNavigation,
  type BiographyReaderNavigation,
} from "../library/biography-navigation";

import { ArtistBiography } from "../components/ArtistBiography";
import { createBiographyReading } from "../library/biography-reading-state";
import { createBiographyArticleLinker } from "../library/biography-catalog";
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
import { ArtistDiscographySection } from "../components/ArtistDiscographySection";
import { createArtistDiscographyRead } from "../library/artist-discography-read";
import { artistDiscography } from "../library/artist-catalogue";
import { createToolPreferences } from "../library/tool-preferences";
import { BiographyText } from "../components/BiographyText";
import { MissingAlbumsStatus } from "../components/MissingAlbumsStatus";
import { SourceBadge } from "../components/SourceBadge";
import { t } from "../i18n";
import { AnnotationPanel } from "../components/AnnotationPanel";
import { ArtistDisplayNames } from "../components/ArtistDisplayNames";
import { CatalogueDisclosure } from "../components/CatalogueDisclosure";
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
export function ArtistPage(
  props: BiographyReaderNavigation & {
    artist: Artist;
    compact: boolean;
    onGenres: (genres: readonly string[]) => void;
    onCountry: (country: string) => void;
  },
) {
  const library = useLibrary();
  const reportExport = createArtistReportExport(() => props.artist);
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
  bindBiographyNavigation(biography, () => props.artist.name, props);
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
      { id: "banner", ref, kind: "banner", title: t("Bannière"), url: banner() },
      { id: "background", ref, kind: "background", title: t("Arrière-plan"), url: background() },
      {
        id: "portrait",
        ref,
        kind: "portrait",
        title: t("Portrait"),
        url: library.image(ref, "portrait"),
      },
      ...library
        .albums()
        .filter((album) => album.artist === ref)
        .slice(0, 200)
        .map((album) => ({
          id: album.reference,
          ref: album.reference,
          kind: "cover",
          title: album.title,
          url: library.image(album.reference, "cover"),
        })),
    ];
    const seen = new Set<string>();
    return images.flatMap(({ id, ref, kind, title, url }) => {
      if (!url || seen.has(url)) return [];
      seen.add(url);
      return [
        {
          id,
          title,
          url,
          ...(library.demo
            ? {}
            : { load: (signal: AbortSignal) => library.originalImage(ref, kind, signal) }),
        },
      ];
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
  const galleryApplication = {
    controls: library.applicationControls,
    allowed: ({ owner, source }: ApplicationAdmission) =>
      library.sessionFor(props.artist.reference) === owner &&
      referenceSource(props.artist.reference) === source,
  };
  library.applicationControls.register("open_artwork", (_, admission) => {
    if (!galleryApplication.allowed(admission)) throw Error("Phémios account changed");
    if (!folderGallery.canOpen() && !folderGallery.loading())
      throw Error("No artist images are available");
    setGallery(true);
    return { opened: "artist_gallery" };
  });
  const selectedCategory = () => (grouped() ? undefined : releaseCategory());
  const discography = createArtistDiscographyRead(
    () => props.artist.reference,
    selectedCategory,
    () => setReleaseCategory(undefined),
    () => preferences.value().artistEditionView === "separate",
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
          : discography.indexed()
            ? []
            : catalogAlbumEditions(
                library.albums(),
                "albums",
                library.annotations,
                preferences.value().artistEditionView === "separate",
              ),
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

  const discographyLoading = () =>
    discography.pendingCapability() ||
    (discography.loading() && !discography.selected()) ||
    (deferred.active() && !deferred.current() && !deferred.error());
  const participations = () =>
    catalogue().credited ? catalogue().selected : catalogue().participations;
  const missingScope = createMemo(() => ({
    artist: props.artist.reference,
    owner: library.sessionFor(props.artist.reference),
  }));
  const [missingWrite, setMissingWrite] = createSignal<{
    scope: ReturnType<typeof missingScope>;
    busy: boolean;
    error: string;
  }>();
  const missingState = () =>
    missingWrite()?.scope === missingScope() ? missingWrite() : undefined;
  async function hideMissing() {
    const scope = missingScope(),
      rows = catalogue().missing;
    if (
      missingState()?.busy ||
      rows.length <= 3 ||
      !scope.owner ||
      scope.owner.account.role === "auditor"
    )
      return;
    setMissingWrite({ scope, busy: true, error: "" });
    try {
      await library.missing.decideMany(rows, true);
    } catch (failure) {
      if (missingScope() === scope)
        setMissingWrite({
          scope,
          busy: false,
          error: failure instanceof Error ? failure.message : String(failure),
        });
    } finally {
      setMissingWrite((previous) =>
        previous?.scope === scope ? { ...previous, busy: false } : previous,
      );
    }
  }
  return (
    <Show
      when={biography.reading()}
      fallback={
        <article
          class="artist-page"
          data-discography-loading={discographyLoading() ? "" : undefined}
        >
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
              application={galleryApplication}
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
                onExport={reportExport.available() ? reportExport.export : undefined}
                exportIdentity={reportExport.identity()}
                onCancelExport={reportExport.cancel}
                annotations={<AnnotationPanel reference={props.artist.reference} kind="artist" />}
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
                        onYear={props.onBiographyYear}
                        onGenre={props.onBiographyGenre}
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
              </ArtistOverview>
              <Show
                when={
                  library.player.current()?.album?.artist === props.artist.reference &&
                  ["playing", "paused"].includes(library.player.visualState().status)
                }
              >
                <ArtistPlaybackSummary
                  reference={library.player.current()?.reference ?? ""}
                  number={library.player.current()?.number}
                  title={library.player.current()?.title ?? ""}
                  album={library.player.current()?.album?.title ?? ""}
                  paused={library.player.visualState().status === "paused"}
                  bars={<PlayingBars reference={library.player.current()?.reference ?? ""} />}
                />
              </Show>
              <Show when={discographyLoading()}>
                <PageLoader inline />
              </Show>
              <Show when={!catalogue().credited}>
                <ArtistDiscographySection
                  hasEditions={catalogue().editions.length > 0}
                  count={selectedTotal() ?? catalogue().selected.length}
                  missingCount={catalogue().missing.length}
                  canHide={
                    !!missingScope().owner && missingScope().owner?.account.role !== "auditor"
                  }
                  busy={missingState()?.busy ?? false}
                  onHide={() => void hideMissing()}
                  filters={publicationFilter()}
                  pagination={primaryPager()}
                >
                  <Feedback error persistent message={missingState()?.error ?? ""} />
                  <PublicationSections
                    grouped={grouped()}
                    albums={catalogue().editions}
                    missing={catalogue().missing}
                    totals={counts()}
                  >
                    {(rows, missing) => (
                      <AlbumGrid
                        withFavourite
                        albums={rows}
                        missing={missing}
                        chronological
                        visibleArtwork
                      />
                    )}
                  </PublicationSections>
                  <Show when={catalogue().showMissing}>
                    <MissingAlbumsStatus artist={props.artist.reference} />
                  </Show>
                </ArtistDiscographySection>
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
                        withFavourite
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
              <Feedback error message={relations.error()} />
              <CatalogueProvenance
                reference={props.artist.reference}
                wrap={(hasProvenance, panel) => (
                  <ArtistMetadataSection
                    hasNames={!!displayNames()}
                    hasContributions={
                      !!relations.current()?.memberships?.items.length ||
                      !!relations.current()?.credit_contributions?.tracks.items.length ||
                      !!relations.current()?.credit_contributions?.editions.items.length ||
                      !!props.artist.relations?.length
                    }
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
                    <Show when={relations.current()}>
                      {(data) => <ArtistRelationDisclosures relations={data()} />}
                    </Show>
                    <Show when={props.artist.relations?.length}>
                      <CatalogueDisclosure heading={t("Collaborations")}>
                        <div class="artist-collaborations">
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
                        </div>
                      </CatalogueDisclosure>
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
        const linker = createBiographyArticleLinker(article, () => props.artist.reference);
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
            onRemove={(row) => {
              void saved.remove(row);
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
                onYear={props.onBiographyYear}
                reference={props.artist.reference}
                text={text}
                linker={linker()}
                onGenre={props.onBiographyGenre}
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
