import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import type { Artist } from "../library/types";

/** Artist and edition year share one wrapping row before optional source badges. */
export function AlbumIdentityLine(props: {
  artist: Pick<Artist, "reference" | "name"> | undefined;
  /** Shown when no principal artist exists: a compilation or an unknown artist. */
  missingArtist: string | undefined;
  year: number | null;
  onYear: (year: number) => void;
  children?: JSX.Element;
}) {
  return (
    <p class="album-edition-line">
      <Show when={props.missingArtist}>
        <span>{props.missingArtist}</span>
      </Show>
      <Show when={props.artist}>
        {(artist) => (
          <a class="album-artist-link" href={`#/artist/${encodeURIComponent(artist().reference)}`}>
            {artist().name}
          </a>
        )}
      </Show>
      <Show when={props.artist || props.missingArtist}>·</Show>
      <Show when={props.year !== null} fallback={<span>{t("Année inconnue")}</span>}>
        <button
          class="metadata-link"
          aria-label={t("Voir les albums de {0}", props.year)}
          onClick={() => props.onYear(props.year!)}
        >
          {props.year}
        </button>
      </Show>
      {props.children}
    </p>
  );
}
