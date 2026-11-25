import { createMemo, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import type { Album, Artist } from "../library/types";
import { AlbumCount } from "./AlbumCount";
/** Present existing credits and compilation facts; the host retains catalogue/playback ownership. */
export function ArtistContributions(props: {
  participations: readonly Album[];
  concerts?: readonly Album[];
  compilations: readonly Album[];
  artists: readonly Artist[];
  filters?: JSX.Element;
  participationPagination?: JSX.Element;
  participationTotal?: number | undefined;
  concertTotal?: number | undefined;
  tracks?: (album: Album) => JSX.Element;
  children: (
    albums: readonly Album[],
    heading?: (album: Album) => JSX.Element,
    details?: (album: Album) => JSX.Element,
  ) => JSX.Element;
}) {
  const artists = createMemo(
    () => new Map(props.artists.map((artist) => [artist.reference, artist])),
  );
  const heading = (album: Album) => {
    const reference = album.artist;
    if (!reference) return t("Artiste principal non renseigné");
    const name = () => artists().get(reference)?.name ?? album.artistName;
    return (
      <Show when={name()} fallback={t("Artiste principal non renseigné")}>
        {(artist) => (
          <a
            class="metadata-link"
            href={`#/artist/${encodeURIComponent(reference)}`}
            title={t("Avec {0}", artist())}
          >
            {t("Avec {0}", artist())}
          </a>
        )}
      </Show>
    );
  };
  return (
    <div class="artist-contributions">
      <Show when={props.concerts?.length}>
        <section class="artist-concerts">
          <div class="section-heading">
            <h2>
              {t((props.concertTotal ?? props.concerts?.length) === 1 ? "Concert" : "Concerts")}
            </h2>
            <span>
              <AlbumCount value={props.concertTotal ?? props.concerts!.length} />
            </span>
          </div>
          {props.children(props.concerts!)}
        </section>
      </Show>
      <Show
        when={props.participations.length}
        fallback={
          <>
            {props.filters}
            {props.participationPagination}
          </>
        }
      >
        <section class="artist-participations">
          <div class="section-heading">
            <h2>
              {t(
                (props.participationTotal ?? props.participations.length) === 1
                  ? "Participation"
                  : "Participations",
              )}
            </h2>
            <span>
              <AlbumCount value={props.participationTotal ?? props.participations.length} />
            </span>
          </div>
          {props.filters}
          {props.children(props.participations, heading, props.tracks)}
          {props.participationPagination}
        </section>
      </Show>
      <Show when={props.compilations.length}>
        <section class="artist-compilations">
          <div class="section-heading">
            <h2>{t(props.compilations.length === 1 ? "Compilation" : "Compilations")}</h2>
            <span>
              <AlbumCount value={props.compilations.length} />
            </span>
          </div>
          {props.children(props.compilations)}
        </section>
      </Show>
    </div>
  );
}
