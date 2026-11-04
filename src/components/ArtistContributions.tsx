import { createMemo, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import type { Album, Artist } from "../library/types";
import { AlbumCount } from "./AlbumCount";
/** Present existing credits and compilation facts; the host retains catalogue/playback ownership. */
export function ArtistContributions(props: {
  participations: readonly Album[];
  compilations: readonly Album[];
  artists: readonly Artist[];
  filters?: JSX.Element;
  children: (albums: readonly Album[], heading?: (album: Album) => JSX.Element) => JSX.Element;
}) {
  const artists = createMemo(
    () => new Map(props.artists.map((artist) => [artist.reference, artist])),
  );
  const heading = (album: Album) => (
    <Show
      when={album.artist ? artists().get(album.artist) : undefined}
      fallback={t("Artiste principal non renseigné")}
    >
      {(artist) => (
        <a
          class="metadata-link"
          href={`#/artist/${encodeURIComponent(artist().reference)}`}
          title={t("Avec {0}", artist().name)}
        >
          {t("Avec {0}", artist().name)}
        </a>
      )}
    </Show>
  );
  return (
    <div class="artist-contributions">
      <Show when={props.participations.length || props.filters}>
        <section class="artist-participations">
          <div class="section-heading">
            <h2>{t(props.participations.length === 1 ? "Participation" : "Participations")}</h2>
            <span>
              <AlbumCount value={props.participations.length} />
            </span>
          </div>
          {props.filters}
          {props.children(props.participations, heading)}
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
