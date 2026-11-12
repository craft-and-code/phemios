import { albumFormatLabel } from "./album-format";
import { createMemo, type Accessor } from "solid-js";
import { t } from "../i18n";
import type { Album, Artist } from "./types";
import type { AccountSession, Annotation } from "./server";
import type { TrackSource } from "./combined-tracks";
import { referenceSource, type SourceId } from "./sources";
import { ratedAlbums, ratedArtists, ratedTrackExpression, albumRating } from "./rated";
import { favouriteAlbums, favouriteArtists, favouriteTrackExpression } from "./favourites";
import { searchAlbum, searchArtist } from "./filtering";
import { personalTrackOrder, sortedPersonalRows, type PersonalSortMode } from "./personal-sort";
import { createPersonalTracks, type PersonalTrackScope } from "./personal-tracks";
import type { PersonalItem, PersonalKind, PersonalSelectionMode } from "./personal-items";
/** Only resident catalogue data and the exact current login enter a personal selection. */
export interface PersonalSelectionSource {
  albums: Accessor<readonly Album[]>;
  artists: Accessor<readonly Artist[]>;
  annotations: Readonly<Record<string, Annotation | undefined>>;
  source: Accessor<SourceId>;
  session: Accessor<AccountSession | undefined>;
  trackSources: Accessor<readonly TrackSource[]>;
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
  const artistIndex = createMemo(
    () => new Map(library.artists().map((artist) => [artist.reference, artist])),
  );
  const matchedAlbums = createMemo(() => {
    const source = library
      .albums()
      .filter((row) => referenceSource(row.reference) === library.source());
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
      ...(album.audioFormats?.length ? { audioFormat: albumFormatLabel(album.audioFormats) } : {}),
      title: album.title,
      metadata: album.year?.toString() ?? t("Année inconnue"),
      rating: rated ? albumRating(album, library.annotations) : undefined,
    })),
  );
  const artistCards = createMemo<PersonalItem[]>(() => {
    const source = library
      .artists()
      .filter((row) => referenceSource(row.reference) === library.source());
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
        metadata: artist.genre,
        rating: rated ? library.annotations[artist.reference]?.rating : undefined,
      }));
  });
  const artists = createMemo(() => sort(artistCards()));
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
            .map(([ref, value]) => [
              ref,
              rated ? value?.rating : value?.loved,
              order() === "added" ? value?.created_at : undefined,
            ]),
        )
      : "",
  );
  const sourceInfo = createMemo(() =>
    library.trackSources().find((row) => row.source === library.source()),
  );
  const catalogue = createMemo(() => JSON.stringify(sourceInfo()));
  const scannedAt = createMemo(() => sourceInfo()?.scannedAt);
  const scope = createMemo<PersonalTrackScope | undefined>(() => {
    const owner = library.session();
    return includesTracks() && owner
      ? {
          owner,
          source: library.source(),
          expression: expression(),
          sort: personalTrackOrder(order(), reverse()),
          catalogue: catalogue() ?? "",
          scannedAt: scannedAt(),
          annotations: annotations(),
        }
      : undefined;
  });
  const tracks = createPersonalTracks(scope, read);
  const trackItems = createMemo<PersonalItem[]>(() =>
    tracks.items().map((track) => ({
      reference: track.reference,
      kind: "track",
      title: track.title,
      metadata: track.album_title ?? t("Titre sans album"),
      rating: rated ? library.annotations[track.reference]?.rating : undefined,
    })),
  );
  const count = () =>
    kind() === "all"
      ? artists().length + albums().length + tracks.total()
      : kind() === "artists"
        ? artists().length
        : kind() === "albums"
          ? albums().length
          : tracks.total();
  return { albums, albumItems, artists, tracks, trackItems, count, includesTracks, expression };
}
