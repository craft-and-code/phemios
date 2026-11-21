import { batch, createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useViewSession } from "../navigation/ViewSession";
import { collectionHref } from "../navigation/collection-menu";
import { useLibrary } from "../library/context";
import { createPersonalSelection } from "../library/personal-selection";
import type { PersonalItem, PersonalSelectionMode } from "../library/personal-items";
import { personalCollectionExpression } from "../library/personal-collection";
import type { FavouriteCollectionCards } from "../components/FavouriteCollectionResults";
import { createToolPreferences } from "../library/tool-preferences";
import { CatalogueTail } from "../components/CatalogueTail";
import { readFavouriteCollections } from "../library/collection-card-actions";
import { CollectionCoverActions } from "../components/CollectionCoverActions";
import { normalizeName } from "../library/filtering";
import { sortedPersonalRows } from "../library/personal-sort";
import { artistPresentationImage } from "../library/artist-presentation";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { sourceCapabilities } from "../library/album-visibility";
import { PersonalSortSelect } from "../components/PersonalSortSelect";
import { PersonalFilters } from "../components/PersonalFilters";
import { PersonalResults } from "../components/PersonalResults";
import { PersonalCoverAnnotation } from "../components/PersonalCoverAnnotation";
import { Feedback } from "../components/Feedback";
import { Button } from "../../packages/ui/Button";
import { PageLoader } from "../components/PageLoader";
import { LibraryCoverSize } from "../components/LibraryCoverSize";
import { CatalogActions } from "../components/CatalogActions";
import { SelectionCollection } from "../components/SelectionCollection";
import { StickyHeader } from "../components/StickyHeader";
import { AccountNotice } from "../components/AccountNotice";
import { Artwork } from "../components/Artwork";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { Icon } from "../components/Icon";
import { SourceBadge } from "../components/SourceBadge";
import { CoverPlay } from "../components/CoverPlay";
import { Pagination } from "../components/Pagination";
import { CoverFlow } from "../components/CoverFlow";
import { LabelLogo } from "../components/LabelLogo";
import { LabelLogoCredit } from "../components/LabelLogoCredit";
import { PersonalArtwork } from "../components/PersonalArtwork";
import { createVisibleCardReads } from "../library/visible-card-reads";
import type { Album } from "../library/types";
import { createCoverPosition } from "../visualizer/cover-position";
import { createCardLayoutRetention } from "../navigation/catalog-presentation";
/** Route adapters keep their own controls while catalogue, reads and rendering stay shared. */
export function PersonalSelectionPage(props: {
  mode: PersonalSelectionMode;
  query: string;
  onNavigate?: (hash: string) => void;
}) {
  const library = useLibrary(),
    controls = useViewSession(),
    rated = props.mode === "ratings",
    [kind, setKind] = controls.control(rated ? "ratedKind" : "favouritesKind"),
    [order, setOrder] = controls.control(rated ? "ratedSort" : "favouritesSort"),
    [reverse, setReverse] = controls.control(rated ? "ratedReverse" : "favouritesReverse"),
    [compact, setCompact] = controls.control(rated ? "ratedCompact" : "favouritesCompact"),
    [minimum, setMinimum] = controls.control("ratedMinimum"),
    [maximum, setMaximum] = controls.control("ratedMaximum"),
    [flow, setFlow] = controls.control("favouritesFlow");
  const preferences = createToolPreferences();
  const coverSection = rated ? "rated" : "favourites";
  const coverSize = createMemo(() => preferences.coverSize(coverSection));
  const grouped = () => preferences.value().personalResultsView === "sections";
  const continuousTracks = () => kind() === "all" && !grouped();
  async function supportsSort(
    source: ReturnType<typeof library.source>,
    owner: NonNullable<ReturnType<typeof library.session>>,
  ) {
    return (await sourceCapabilities(source, owner)).includes("personal_selection_sort_v1");
  }
  const trackSort = createDiagnosticRead(
    () => {
      const owner = library.session();
      return owner && (kind() === "all" || kind() === "tracks")
        ? { source: library.source(), owner }
        : false;
    },
    ({ source, owner }) => supportsSort(source, owner),
  );
  const selection = createPersonalSelection(
    library,
    {
      mode: props.mode,
      query: () => props.query,
      kind,
      minimum,
      maximum,
      reverse,
      order,
      continuousTracks,
    },
    async (scope, offset) =>
      requestAede(
        "/api/me/v1/search",
        {
          expression: scope.expression,
          offset: String(offset),
          limit: "50",
          ...((await supportsSort(scope.source, scope.owner)) && scope.sort
            ? { sort: scope.sort }
            : {}),
        },
        "GET",
        null,
        scope.source,
        scope.owner,
      ),
  );
  const position = createCoverPosition();
  let page: HTMLElement | undefined;
  const changeLayout = createCardLayoutRetention(() => page, ".album-card, .collection-card");
  const flowAvailable = () => !rated && kind() === "albums";
  const flowing = () => flowAvailable() && flow() && !compact() && selection.albums().length > 0;
  const albumIndex = createMemo(
    () =>
      new Map(
        [...library.albums(), ...selection.albums()].map((album) => [album.reference, album]),
      ),
  );
  const collectionScope = createMemo(() => {
    const owner = library.session();
    return !rated && owner && (kind() === "all" || kind() === "collections")
      ? { owner, source: library.source(), policy: library.parental?.viewScope() }
      : false;
  });
  const favouriteRead = createDiagnosticRead(collectionScope, ({ source, owner }, admission) =>
    readFavouriteCollections(source, owner, admission.current),
  );
  const favouriteRows = createMemo(() =>
    sortedPersonalRows(
      (favouriteRead.current()?.rows ?? [])
        .filter((row) => normalizeName(row.name).includes(normalizeName(props.query)))
        .map((row) => ({ ...row, reference: row.id })),
      order(),
      reverse(),
      (row) => row.name,
      (row) => row.createdAt,
    ),
  );
  const [collectionFeedback, setCollectionFeedback] = createSignal<{
    scope: ReturnType<typeof collectionScope>;
    message: string;
    error: boolean;
  }>();
  const feedback = () => {
    const value = collectionFeedback();
    return value?.scope === collectionScope() ? value : undefined;
  };
  const favouriteError = () =>
    favouriteRead.error() || (feedback()?.error ? feedback()?.message : undefined);
  const collectionCards: FavouriteCollectionCards = {
    get rows() {
      return favouriteRows();
    },
    get supported() {
      return favouriteRead.current()?.supported ?? false;
    },
    get error() {
      return favouriteError();
    },
    get retry() {
      return favouriteRead.error() ? favouriteRead.refetch : undefined;
    },
    artwork: (reference) => <CatalogueArtwork reference={reference} />,
    onOpen: (id) => props.onNavigate?.(collectionHref(id, library.source())),
    coverActions: (row) => (
      <CollectionCoverActions
        row={row}
        onChanged={() => void favouriteRead.refetchAfterWrite()}
        onFeedback={(message, error) =>
          setCollectionFeedback({ scope: collectionScope(), message, error })
        }
      />
    ),
  };
  const connecting = () => library.restoringSessions() || (!library.session() && library.busy());
  const annotationStatus = () => library.annotationStatus(library.source());
  const needsAnnotations = () => kind() !== "tracks" && kind() !== "collections";
  const cataloguePending = () =>
    selection.catalogueRows.pending() ||
    favouriteRead.pending() ||
    (needsAnnotations() && (connecting() || annotationStatus().pending));
  const missingCount = () =>
    cataloguePending() ||
    (needsAnnotations() && !!annotationStatus().error) ||
    !!selection.catalogueRows.error() ||
    !!favouriteRead.error();
  const catalogueActivity = (group: "artists" | "albums" | "labels") => {
    const read = selection.catalogueRows[group];
    return (
      !(rated && read.current()) &&
      (connecting() ||
        annotationStatus().pending ||
        !!annotationStatus().error ||
        read.pending() ||
        !!read.error())
    );
  };
  const trackIndex = createMemo(
    () => new Map(selection.tracks.items().map((track) => [track.reference, track])),
  );
  const artistIndex = createMemo(
    () => new Map(selection.artistRows().map((artist) => [artist.reference, artist])),
  );
  function imageKind(reference: string) {
    const media = artistIndex().get(reference)?.media;
    return artistPresentationImage("discography", (kind) => (media?.[kind] ? kind : undefined));
  }
  const imageScope = createMemo(() => {
    const owner = library.session(),
      snapshot = library.publicSnapshot(library.source());
    return owner && snapshot?.catalogueOnDemand ? { owner, snapshot } : undefined;
  });
  const recovery = createVisibleCardReads({
    enabled: () => !!imageScope(),
    scope: () => imageScope(),
    cached: (reference) => {
      const kind = imageKind(reference);
      return !kind || !!(library.image(reference, kind) || library.imageError(reference, kind));
    },
    load: async (reference) => {
      const kind = imageKind(reference);
      if (kind) await library.warmImage(reference, kind);
    },
    failed: () => {}, // Artwork failures are displayed through the library cache.
  });
  createEffect(() => {
    imageScope();
    recovery.refresh();
  });
  onCleanup(recovery.dispose);
  function albumArtwork(album: Album) {
    return <Artwork album={album} priority />;
  }
  function artwork(item: PersonalItem) {
    if (item.kind === "label")
      return (
        <div class="artwork real-art label-card-artwork">
          <LabelLogo reference={item.reference} name={item.title} available={item.logo} large />
        </div>
      );
    const release =
      item.kind === "album" ? item.reference : trackIndex().get(item.reference)?.release;
    const album = albumIndex().get(release ?? "");
    if (album) return albumArtwork(album);
    if (release) return <CatalogueArtwork reference={release} />;
    const image = () =>
      item.kind === "artist"
        ? artistPresentationImage("discography", (kind) => library.image(item.reference, kind))
        : undefined;
    return (
      <PersonalArtwork
        reference={item.reference}
        observe={item.kind === "artist" && imageScope() ? recovery.visibility : undefined}
      >
        <div class="artwork real-art" role="img" aria-label={item.title}>
          <Show
            when={image()}
            fallback={
              <span class="cover-fallback">
                <Icon name={item.kind === "artist" ? "users" : "playlist"} />
              </span>
            }
          >
            {(url) => <img src={url()} alt="" loading="lazy" decoding="async" />}
          </Show>
        </div>
      </PersonalArtwork>
    );
  }
  return (
    <section
      ref={(element) => {
        page = element;
      }}
      class="page personal-item-page result-page personal-selection-page"
      style={{ "--album-cover-min": coverSize() + "px" }}
      classList={{ "density-compact": compact(), "rated-page": rated, "favourites-page": !rated }}
    >
      <StickyHeader separator={false} visible={!!library.session()}>
        <PersonalFilters
          mode={props.mode}
          kind={kind()}
          onKind={setKind}
          sizing={
            <LibraryCoverSize
              preferences={preferences}
              section={coverSection}
              disabled={flowing()}
            />
          }
          count={
            missingCount() ||
            (selection.includesTracks() && (selection.tracks.pending() || selection.tracks.error()))
              ? undefined
              : selection.count() + favouriteRows().length
          }
          bounds={
            rated
              ? {
                  minimum: minimum(),
                  maximum: maximum(),
                  onRange: (low, high) =>
                    batch(() => {
                      setMinimum(low);
                      setMaximum(high);
                    }),
                }
              : undefined
          }
        >
          <CatalogActions
            leading={<PersonalSortSelect value={order()} reverse={reverse()} onChange={setOrder} />}
            reverseLabel={t("Inverser le tri")}
            reverse={reverse()}
            compact={compact()}
            coverFlow={flowing()}
            onReverse={() => setReverse(!reverse())}
            onCompact={() =>
              changeLayout(
                () =>
                  batch(() => {
                    if (!rated) setFlow(false);
                    setCompact(!compact());
                  }),
                flowing() ? position.current() : undefined,
              )
            }
            onCoverFlow={
              flowAvailable()
                ? () =>
                    changeLayout(
                      () =>
                        batch(() => {
                          setCompact(false);
                          setFlow(!flow());
                        }),
                      flowing() ? position.current() : undefined,
                      flowing() ? undefined : (reference) => position.select(reference, reverse()),
                    )
                : undefined
            }
          >
            <Show when={kind() === "albums" || kind() === "tracks"}>
              <SelectionCollection
                disabled={!selection.count()}
                expression={
                  kind() === "tracks"
                    ? selection.expression()
                    : personalCollectionExpression(
                        rated ? "rated" : "favourites",
                        props.query,
                        minimum(),
                        maximum(),
                      )
                }
              />
            </Show>
          </CatalogActions>
        </PersonalFilters>
      </StickyHeader>
      <Show when={!connecting()}>
        <AccountNotice />
      </Show>
      <Show when={connecting() && !library.session()}>
        <PageLoader />
      </Show>
      <Show when={library.session()}>
        <Show when={needsAnnotations() && annotationStatus().error}>
          <Feedback error persistent message={annotationStatus().error} />
          <Button onClick={() => void library.refreshAnnotations(library.source())}>
            {t("Réessayer")}
          </Button>
        </Show>
        <Show when={selection.catalogueRows.error()}>
          <Feedback error persistent message={selection.catalogueRows.error()} />
          <Button onClick={selection.catalogueRows.retry}>{t("Réessayer")}</Button>
        </Show>
        <Show when={trackSort.current() === false}>
          <p class="notice">{t("Mettez à jour Aède pour appliquer ce tri aux pistes.")}</p>
        </Show>
        <Show
          when={flowing()}
          fallback={
            <PersonalResults
              mode={props.mode}
              kind={kind()}
              grouped={grouped()}
              sort={order()}
              reverse={reverse()}
              albums={selection.albumItems()}
              artists={selection.artists()}
              labels={selection.labels()}
              details={(item) =>
                item.kind === "label" ? (
                  <LabelLogoCredit reference={item.reference} available={item.logo} />
                ) : undefined
              }
              tracks={selection.trackItems()}
              catalogueActivity={catalogueActivity}
              cataloguePending={cataloguePending()}
              collections={
                favouriteRows().length ||
                favouriteError() ||
                (kind() === "collections" && !favouriteRead.pending())
                  ? collectionCards
                  : undefined
              }
              tracksPending={selection.tracks.pending()}
              tracksError={selection.tracks.error()}
              onRetry={() => void selection.tracks.refresh()}
              artwork={artwork}
              source={(item) => <SourceBadge reference={item.reference} />}
              actions={(item) => (
                <>
                  <CoverPlay reference={item.reference} title={item.title} />
                  <PersonalCoverAnnotation
                    mode={props.mode}
                    reference={item.reference}
                    title={item.title}
                    rating={item.rating}
                  />
                </>
              )}
            >
              <Show
                when={continuousTracks() && selection.tracks.more() && !selection.tracks.error()}
              >
                <CatalogueTail
                  busy={selection.tracks.pending()}
                  onMore={selection.tracks.append}
                  onRetry={selection.tracks.refresh}
                />
              </Show>
              <Show when={!continuousTracks() && selection.tracks.total() > 50}>
                <Pagination
                  offset={selection.tracks.offset()}
                  size={50}
                  total={selection.tracks.total()}
                  count={selection.tracks.items().length}
                  busy={selection.tracks.pending()}
                  onOffset={selection.tracks.setOffset}
                />
              </Show>
            </PersonalResults>
          }
        >
          <div class="personal-albums personal-flow">
            <CoverFlow
              albums={selection.albums()}
              position={position}
              reverse={reverse()}
              albumArtwork={albumArtwork}
              scrubByAlbum={order() === "added"}
              albumActions={(album) => (
                <PersonalCoverAnnotation
                  mode="favourites"
                  reference={album.reference}
                  title={album.title}
                />
              )}
            />
          </div>
        </Show>
      </Show>
      <Feedback message={feedback()?.error ? "" : (feedback()?.message ?? "")} />
    </section>
  );
}
