import { CopyTextButton } from "./CopyTextButton";
import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { countryName, t, locale } from "../i18n";
import type { Station } from "../radio/directory";
import type { RadioTrack } from "../radio/now-playing";
import { radioSongQuery } from "../radio/song-art";
import { StationLogo } from "./StationLogo";
import { podcastArtworkUrl } from "../podcasts/artwork";
import storeBadge from "../radio/itunes-store-badge.png";
import "./PlaybackCoverDetails.css";
type Listing = { artwork: string; url: string; kind?: "artist" };
interface Props {
  station: Station;
  onCopy: (text: string) => Promise<void>;
  track?: RadioTrack | undefined;
  loadLogo?: (uuid: string) => Promise<ArrayBuffer>;
  lookup: (
    artist: string,
    title: string,
    album: string,
    country: string,
  ) => Promise<Listing | null>;
}
/** Broadcast metadata and optional store artwork never control the audio transport. */
export function PlaybackRadio(props: Props) {
  const song = createMemo(() => radioSongQuery(props.track), undefined, {
    equals: (a, b) => a?.artist === b?.artist && a?.title === b?.title && a?.album === b?.album,
  });
  const [listing, setListing] = createSignal<Listing>();
  const [thumbnail, setThumbnail] = createSignal("");
  createEffect(() => {
    const current = song();
    setListing(undefined);
    setThumbnail("");
    if (!current) return;
    const { artist, title, album } = current;
    const country = new Intl.Locale(navigator.language || locale()).maximize().region ?? "US";
    let retired = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    async function lookup(remaining: number) {
      try {
        const match = await props.lookup(artist, title, album, country);
        if (!retired && match) setListing(match);
      } catch (failure) {
        // A rapid retune may briefly share the preceding request's bounded native worker.
        if (!retired && remaining && String(failure).includes("Recherche iTunes en cours"))
          timer = setTimeout(() => void lookup(remaining - 1), 3500);
      }
    }
    void lookup(5);
    onCleanup(() => {
      retired = true;
      clearTimeout(timer);
    });
  });
  return (
    <section class="playback-cover-host playback-external" aria-label={t("Radio en direct")}>
      <div class="playback-cover-details">
        <div class="playback-cover-left">
          <div class="playback-cover-perspective external-programme-art">
            <Show
              when={listing()}
              fallback={
                <StationLogo
                  uuid={props.station.uuid}
                  image={props.station.image}
                  load={props.loadLogo}
                />
              }
            >
              {(listing) => (
                <img
                  src={
                    thumbnail() === listing().artwork
                      ? listing().artwork
                      : podcastArtworkUrl(listing().artwork)
                  }
                  alt={(listing().kind === "artist" ? song()?.artist : song()?.title) ?? ""}
                  onError={(event) => {
                    if (event.currentTarget.src !== listing().artwork)
                      setThumbnail(listing().artwork);
                    else setListing(undefined);
                  }}
                />
              )}
            </Show>
          </div>
        </div>
        <div class="playback-cover-information">
          <p class="eyebrow">{t("Radio en direct")}</p>
          <h1>{song()?.title ?? props.track?.title ?? props.station.name}</h1>
          <Show when={song()?.artist}>{(name) => <h2>{name()}</h2>}</Show>
          <Show when={props.track}>
            <p class="playback-cover-album">
              {[props.station.name, props.track?.album].filter(Boolean).join(" · ")}
            </p>
          </Show>
          <div class="radio-programme-facts">
            <p class="muted">
              {[
                countryName(props.station.countryCode, props.station.country),
                props.station.codec,
                props.station.bitrate ? props.station.bitrate + " kbit/s" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <Show when={props.track?.title.trim()}>
              <CopyTextButton
                text={
                  song()
                    ? `${song()!.artist} — ${song()!.title}`
                    : (props.track?.title.trim() ?? "")
                }
                label={t("Copier l’artiste et le titre")}
                onCopy={props.onCopy}
              />
            </Show>
          </div>
          <div class="radio-song-actions">
            <Show when={listing()}>
              {(listing) => (
                <a href={listing().url} target="_blank" rel="noopener noreferrer">
                  <Show
                    when={listing().kind !== "artist"}
                    fallback={<span class="metadata-link">{t("Photo de l’artiste · Deezer")}</span>}
                  >
                    <img
                      src={storeBadge}
                      width="138"
                      height="40"
                      alt={t("Voir cette piste sur l’iTunes Store")}
                    />
                  </Show>
                </a>
              )}
            </Show>
          </div>
        </div>
      </div>
    </section>
  );
}
