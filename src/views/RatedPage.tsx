import { RatedFilters } from "../components/RatedFilters";
import { useViewSession } from "../navigation/ViewSession";
import { CatalogActions } from "../components/CatalogActions";
import { AccountNotice } from "../components/AccountNotice";
import { StickyHeader } from "../components/StickyHeader";
import { SelectionCollection } from "../components/SelectionCollection";
import { personalCollectionExpression } from "../library/personal-collection";
import type { RatedItem } from "../components/RatedItemGrid";
import { RatedResults } from "../components/RatedResults";
import { Artwork } from "../components/Artwork";
import { Icon } from "../components/Icon";
import { SourceBadge } from "../components/SourceBadge";
import { CoverPlay } from "../components/CoverPlay";
import { Pagination } from "../components/Pagination";
import { batch, createMemo, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { ratedAlbums, albumRating, ratedArtists, ratedTrackExpression } from "../library/rated";
import { createRatedTracks, type RatedTrackScope } from "../library/rated-tracks";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "../library/sources";
import { searchAlbum, normalizeName } from "../library/filtering";
import { artistPresentationImage } from "../library/artist-presentation";
/** Owner-private mixed ratings reuse Aède track queries and the existing album/artist projection. */
export function RatedPage(props: { query: string }) {
  const library = useLibrary(),
    [kind, setKind] = useViewSession().control("ratedKind"),
    [minimum, setMinimum] = useViewSession().control("ratedMinimum"),
    [reverse, setReverse] = useViewSession().control("ratedReverse"),
    [compact, setCompact] = useViewSession().control("ratedCompact"),
    [maximum, setMaximum] = useViewSession().control("ratedMaximum");
  const ownRating = (reference: string) => library.annotations[reference]?.rating;
  const sort = (
    a: { title: string; rating?: number | null | undefined },
    b: { title: string; rating?: number | null | undefined },
  ) =>
    ((b.rating ?? 0) - (a.rating ?? 0) ||
      normalizeName(a.title).localeCompare(normalizeName(b.title))) * (reverse() ? -1 : 1);
  const albums = () =>
    ratedAlbums(
      library.albums().filter((row) => referenceSource(row.reference) === library.source()),
      library.annotations,
      minimum(),
      maximum(),
    )
      .filter((album) =>
        searchAlbum(
          album,
          library.artists().find((artist) => artist.reference === album.artist),
          props.query,
        ),
      )
      .sort((a, b) =>
        sort(
          { title: a.title, rating: albumRating(a, library.annotations) },
          { title: b.title, rating: albumRating(b, library.annotations) },
        ),
      );
  const artists = (): RatedItem[] =>
    ratedArtists(
      library.artists().filter((row) => referenceSource(row.reference) === library.source()),
      library.annotations,
      minimum(),
      maximum(),
    )
      .filter((artist) =>
        normalizeName(`${artist.name} ${artist.genre}`).includes(normalizeName(props.query)),
      )
      .map((artist) => ({
        reference: artist.reference,
        kind: "artist" as const,
        title: artist.name,
        metadata: artist.genre,
        rating: ownRating(artist.reference),
      }))
      .sort(sort);
  const albumItems = (): RatedItem[] =>
    albums().map((album) => ({
      reference: album.reference,
      kind: "album",
      title: album.title,
      metadata: album.year?.toString() ?? t("Année inconnue"),
      rating: albumRating(album, library.annotations),
    }));
  const includesTracks = () => kind() === "all" || kind() === "tracks";
  const expression = () => ratedTrackExpression(props.query, minimum(), maximum());
  const annotationRevision = createMemo(() =>
    includesTracks()
      ? JSON.stringify(
          Object.entries(library.annotations)
            .filter(
              ([ref]) => ref.startsWith("track:") && referenceSource(ref) === library.source(),
            )
            .map(([ref, value]) => [ref, value?.rating]),
        )
      : "",
  );
  const catalogue = createMemo(() =>
    JSON.stringify(library.trackSources().find((row) => row.source === library.source())),
  );
  const trackScope = createMemo<RatedTrackScope | undefined>(() => {
    const owner = library.session();
    return includesTracks() && owner
      ? {
          owner,
          source: library.source(),
          expression: expression(),
          catalogue: catalogue() ?? "",
          scannedAt: library.trackSources().find((row) => row.source === library.source())
            ?.scannedAt,
          annotations: annotationRevision(),
        }
      : undefined;
  });
  const tracks = createRatedTracks(trackScope, (held, offset) =>
    requestAede(
      "/api/me/v1/search",
      { expression: held.expression, offset: String(offset), limit: "50" },
      "GET",
      null,
      held.source,
      held.owner,
    ),
  );
  const trackItems = (): RatedItem[] =>
    tracks.items().map((track) => ({
      reference: track.reference,
      kind: "track",
      title: track.title,
      metadata: track.album_title ?? t("Titre sans album"),
      rating: ownRating(track.reference),
    }));
  const count = () =>
    kind() === "all"
      ? tracks.total() + albums().length + artists().length
      : kind() === "tracks"
        ? tracks.total()
        : kind() === "artists"
          ? artists().length
          : albums().length;
  function artwork(item: RatedItem) {
    const track = tracks.items().find((row) => row.reference === item.reference);
    const album = library
      .albums()
      .find((row) => row.reference === (item.kind === "album" ? item.reference : track?.release));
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
    <section class="page result-page rated-page" classList={{ "density-compact": compact() }}>
      <StickyHeader visible={!!library.session()}>
        <RatedFilters
          kind={kind()}
          minimum={minimum()}
          maximum={maximum()}
          count={includesTracks() && (tracks.pending() || tracks.error()) ? undefined : count()}
          onKind={setKind}
          onRange={(low, high) =>
            batch(() => {
              setMinimum(low);
              setMaximum(high);
            })
          }
        >
          <CatalogActions
            reverseLabel={t("Inverser le tri")}
            reverse={reverse()}
            compact={compact()}
            onReverse={includesTracks() ? undefined : () => setReverse(!reverse())}
            onCompact={() => setCompact(!compact())}
          >
            <Show when={kind() === "albums" || kind() === "tracks"}>
              <SelectionCollection
                disabled={!count()}
                expression={
                  kind() === "tracks"
                    ? expression()
                    : personalCollectionExpression("rated", props.query, minimum(), maximum())
                }
              />
            </Show>
          </CatalogActions>
        </RatedFilters>
      </StickyHeader>
      <AccountNotice />
      <Show when={library.session()}>
        <RatedResults
          kind={kind()}
          albums={albumItems()}
          tracks={trackItems()}
          artists={artists()}
          tracksPending={tracks.pending()}
          tracksError={tracks.error()}
          onRetry={() => void tracks.refresh()}
          artwork={artwork}
          source={(item) => <SourceBadge reference={item.reference} />}
          actions={(item) => (
            <CoverPlay reference={item.reference} title={item.title} append={compact()} />
          )}
        >
          <Show when={tracks.total() > 50}>
            <Pagination
              offset={tracks.offset()}
              size={50}
              total={tracks.total()}
              count={tracks.items().length}
              busy={tracks.pending()}
              onOffset={tracks.setOffset}
            />
          </Show>
        </RatedResults>
      </Show>
    </section>
  );
}
