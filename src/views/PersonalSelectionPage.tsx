import { batch, createMemo, Show } from "solid-js";
import { useViewSession } from "../navigation/ViewSession";
import { useLibrary } from "../library/context";
import { createPersonalSelection } from "../library/personal-selection";
import type { PersonalItem, PersonalSelectionMode } from "../library/personal-items";
import { personalCollectionExpression } from "../library/personal-collection";
import { artistPresentationImage } from "../library/artist-presentation";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { sourceCapabilities } from "../library/album-visibility";
import { PersonalSortSelect } from "../components/PersonalSortSelect";
import { PersonalFilters } from "../components/PersonalFilters";
import { PersonalResults } from "../components/PersonalResults";
import { CatalogActions } from "../components/CatalogActions";
import { SelectionCollection } from "../components/SelectionCollection";
import { StickyHeader } from "../components/StickyHeader";
import { AccountNotice } from "../components/AccountNotice";
import { Artwork } from "../components/Artwork";
import { Icon } from "../components/Icon";
import { SourceBadge } from "../components/SourceBadge";
import { CoverPlay } from "../components/CoverPlay";
import { Pagination } from "../components/Pagination";
import { CoverFlow } from "../components/CoverFlow";
import { createCoverPosition } from "../visualizer/cover-position";
/** Route adapters keep their own controls while catalogue, reads and rendering stay shared. */
export function PersonalSelectionPage(props: { mode: PersonalSelectionMode; query: string }) {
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
    { mode: props.mode, query: () => props.query, kind, minimum, maximum, reverse, order },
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
  const flowAvailable = () => !rated && kind() === "albums";
  const flowing = () => flowAvailable() && flow() && !compact() && selection.albums().length > 0;
  const albumIndex = createMemo(
    () => new Map(library.albums().map((album) => [album.reference, album])),
  );
  const trackIndex = createMemo(
    () => new Map(selection.tracks.items().map((track) => [track.reference, track])),
  );
  function artwork(item: PersonalItem) {
    const release =
      item.kind === "album" ? item.reference : trackIndex().get(item.reference)?.release;
    const album = albumIndex().get(release ?? "");
    if (album) return <Artwork album={album} />;
    const image = () =>
      item.kind === "artist"
        ? artistPresentationImage("discography", (kind) => library.image(item.reference, kind))
        : undefined;
    return (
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
    );
  }
  return (
    <section
      class="page personal-item-page result-page personal-selection-page"
      classList={{ "density-compact": compact(), "rated-page": rated, "favourites-page": !rated }}
    >
      <StickyHeader visible={!!library.session()}>
        <PersonalFilters
          mode={props.mode}
          kind={kind()}
          onKind={setKind}
          count={
            selection.includesTracks() && (selection.tracks.pending() || selection.tracks.error())
              ? undefined
              : selection.count()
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
            onCompact={() => {
              if (!rated) setFlow(false);
              setCompact(!compact());
            }}
            onCoverFlow={
              flowAvailable()
                ? () => {
                    setCompact(false);
                    setFlow(!flow());
                  }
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
      <AccountNotice />
      <Show when={library.session()}>
        <Show when={trackSort.current() === false}>
          <p class="notice">{t("Mettez à jour Aède pour appliquer ce tri aux pistes.")}</p>
        </Show>
        <Show
          when={flowing()}
          fallback={
            <PersonalResults
              mode={props.mode}
              kind={kind()}
              albums={selection.albumItems()}
              artists={selection.artists()}
              tracks={selection.trackItems()}
              tracksPending={selection.tracks.pending()}
              tracksError={selection.tracks.error()}
              onRetry={() => void selection.tracks.refresh()}
              artwork={artwork}
              source={(item) => <SourceBadge reference={item.reference} />}
              actions={(item) => (
                <CoverPlay reference={item.reference} title={item.title} append={compact()} />
              )}
            >
              <Show when={selection.tracks.total() > 50}>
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
            <CoverFlow albums={selection.albums()} position={position} reverse={reverse()} />
          </div>
        </Show>
      </Show>
    </section>
  );
}
