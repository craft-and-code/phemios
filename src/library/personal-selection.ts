import { audioMetadataLine } from "./album-format";
import { createMemo, type Accessor } from "solid-js";
import { t } from "../i18n";
import type { Album, Artist } from "./types";
import type { AccountSession, Annotation, Snapshot } from "./server";
import type { TrackSource } from "./combined-tracks";
import { referenceSource, type SourceId } from "./sources";
import { ratedAlbums, ratedArtists, ratedTrackExpression, albumRating } from "./rated";
import { favouriteAlbums, favouriteArtists, favouriteTrackExpression } from "./favourites";
import { searchAlbum, searchArtist, normalizeName } from "./filtering";
import { personalTrackOrder, sortedPersonalRows, type PersonalSortMode } from "./personal-sort";
import { createPersonalTracks, type PersonalTrackScope } from "./personal-tracks";
import type { PersonalItem, PersonalKind, PersonalSelectionMode } from "./personal-items";
import { createPersonalCatalogue } from "./personal-catalogue";
import { annotateAlbum } from "./album-annotation";
import { annotateArtist } from "./artist-annotation";
/** Personal results follow the catalogue and annotations of the exact current login. */
export interface PersonalSelectionSource {
  albums: Accessor<readonly Album[]>;
  artists: Accessor<readonly Artist[]>;
  annotations: Readonly<Record<string, Annotation | undefined>>;
  source: Accessor<SourceId>;
  session: Accessor<AccountSession | undefined>;
  trackSources: Accessor<readonly TrackSource[]>;
  publicSnapshot?: (source: SourceId) => Snapshot | undefined;
  parental?: { viewScope: () => unknown };
}
/** Aède owns query semantics; both views share scoping, page admission and presentation metadata. */
export function createPersonalSelection(
  library: PersonalSelectionSource,
  options: {
    mode: PersonalSelectionMode;
    query: Accessor<string>;
    kind: Accessor<PersonalKind>;
    minimum: Accessor<number>;
    maximum: Accessor<number>;
    reverse: Accessor<boolean>;
    order?: Accessor<PersonalSortMode>;
    continuousTracks?: Accessor<boolean>;
  },
  read: (scope: PersonalTrackScope, offset: number) => Promise<unknown>,
) {
  const rated = options.mode === "ratings";
  const kind = createMemo(options.kind),
    query = createMemo(options.query),
    minimum = createMemo(options.minimum),
    maximum = createMemo(options.maximum),
    reverse = createMemo(options.reverse),
    order = createMemo(() => options.order?.() ?? "added");
  const sort = <T extends { reference: string; title: string }>(rows: readonly T[]) =>
    sortedPersonalRows(
      rows,
      order(),
      reverse(),
      (row) => row.title,
      (row) => library.annotations[row.reference]?.created_at,
    );
  const catalogueRows = createPersonalCatalogue(library, { rated, kind, minimum, maximum });
  const artistRows = createMemo(() =>
    catalogueRows.active()
      ? (catalogueRows.artists.current() ?? []).map((row) =>
          annotateArtist(row, library.annotations[row.reference]),
        )
      : library.artists(),
  );
  const albumRows = createMemo(() =>
    catalogueRows.active()
      ? (catalogueRows.albums.current() ?? []).map((row) =>
          annotateAlbum(row, library.annotations[row.reference]),
        )
      : library.albums(),
  );
  const artistIndex = createMemo(
    () =>
      new Map(
        (catalogueRows.active() ? [] : artistRows()).map((artist) => [artist.reference, artist]),
      ),
  );
  const matchedAlbums = createMemo(() => {
    const source = albumRows().filter((row) => referenceSource(row.reference) === library.source());
    return (
      rated
        ? ratedAlbums(source, library.annotations, minimum(), maximum())
        : favouriteAlbums(source, library.annotations)
    ).filter((album) => searchAlbum(album, artistIndex().get(album.artist ?? ""), query()));
  });
  const albums = createMemo(() => sort(matchedAlbums()));
  const albumItems = createMemo<PersonalItem[]>(() =>
    albums().map((album) => ({
      reference: album.reference,
      kind: "album",
      audioFormat: audioMetadataLine(album.year, album.audioFormats) || t("Année inconnue"),
      title: album.title,
      createdAt: library.annotations[album.reference]?.created_at,
      metadata: "",
      rating: rated ? albumRating(album, library.annotations) : undefined,
    })),
  );
  const artistCards = createMemo<PersonalItem[]>(() => {
    const source = artistRows().filter(
      (row) => referenceSource(row.reference) === library.source(),
    );
    return (
      rated
        ? ratedArtists(source, library.annotations, minimum(), maximum())
        : favouriteArtists(source, library.annotations)
    )
      .filter((artist) => searchArtist(artist, query()))
      .map((artist) => ({
        reference: artist.reference,
        kind: "artist" as const,
        title: artist.name,
        createdAt: library.annotations[artist.reference]?.created_at,
        metadata: artist.genre,
        rating: rated ? library.annotations[artist.reference]?.rating : undefined,
      }));
  });
  const artists = createMemo(() => sort(artistCards()));
  const labels = createMemo<PersonalItem[]>(() =>
    sort(
      (kind() === "all" || kind() === "labels" ? (catalogueRows.labels.current() ?? []) : [])
        .filter((row) => {
          const annotation = library.annotations[row.reference];
          const rating = annotation?.rating;
          return (
            (rated
              ? rating != null && rating >= minimum() && rating <= maximum()
              : annotation?.loved) &&
            normalizeName(row.name).includes(normalizeName(query().trim()))
          );
        })
        .map((row) => ({
          reference: row.reference,
          kind: "label" as const,
          title: row.name,
          metadata: "",
          logo: row.logo,
          createdAt: library.annotations[row.reference]?.created_at,
          rating: rated ? library.annotations[row.reference]?.rating : undefined,
        })),
    ),
  );
  const includesTracks = () => kind() === "all" || kind() === "tracks";
  const expression = createMemo(() =>
    rated ? ratedTrackExpression(query(), minimum(), maximum()) : favouriteTrackExpression(query()),
  );
  const annotations = createMemo(() =>
    includesTracks()
      ? JSON.stringify(
          Object.entries(library.annotations)
            // First-seen cleared values still invalidate results when the annotation cache is incomplete.
            .filter(
              ([ref]) => ref.startsWith("track:") && referenceSource(ref) === library.source(),
            )
            .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
            .map(([ref, value]) => {
              const created = order() === "added" ? value?.created_at : undefined;
              if (!rated) return [ref, value?.loved, created];
              const rating = value?.rating ?? 0;
              const matches = rating >= minimum() && rating <= maximum();
              return [ref, matches, matches ? created : undefined];
            }),
        )
      : "",
  );
  const sourceInfo = createMemo(() =>
    library.trackSources().find((row) => row.source === library.source()),
  );
  const catalogue = createMemo(() =>
    JSON.stringify(
      rated
        ? [
            sourceInfo(),
            library.publicSnapshot?.(library.source())?.catalogueOnDemand?.revision,
            library.parental?.viewScope(),
          ]
        : sourceInfo(),
    ),
  );
  const scannedAt = createMemo(() => sourceInfo()?.scannedAt);
  const continuous = createMemo(() => options.continuousTracks?.() === true);
  const criteria = createMemo<Omit<PersonalTrackScope, "annotations"> | undefined>(() => {
    const owner = library.session();
    return includesTracks() && owner
      ? {
          owner,
          source: library.source(),
          expression: expression(),
          sort: personalTrackOrder(order(), reverse()),
          catalogue: catalogue() ?? "",
          scannedAt: scannedAt(),
          ...(continuous() && { continuous: true }),
        }
      : undefined;
  });
  const scope = createMemo<PersonalTrackScope | undefined>(() => {
    const held = criteria();
    return held && { ...held, annotations: annotations(), ...(rated && { selection: held }) };
  });
  const tracks = createPersonalTracks(scope, read);
  const trackItems = createMemo<PersonalItem[]>(() =>
    tracks.items().map((track) => ({
      reference: track.reference,
      kind: "track",
      title: track.title,
      createdAt: library.annotations[track.reference]?.created_at,
      metadata: track.album_title ?? t("Piste sans album"),
      audioFormat: audioMetadataLine(track.album?.year, track.audio_format && [track.audio_format]),
      rating: rated ? library.annotations[track.reference]?.rating : undefined,
    })),
  );
  const count = () =>
    kind() === "all"
      ? artists().length + albums().length + labels().length + tracks.total()
      : kind() === "artists"
        ? artists().length
        : kind() === "albums"
          ? albums().length
          : kind() === "labels"
            ? labels().length
            : tracks.total();
  return {
    identity: criteria,
    albums,
    albumItems,
    labels,
    artists,
    tracks,
    trackItems,
    count,
    includesTracks,
    expression,
    catalogueRows,
    artistRows,
  };
}
