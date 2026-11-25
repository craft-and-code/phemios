import { RadioCoverActions } from "./RadioCoverActions";
import { For } from "solid-js";
import type { Station } from "../radio/directory";
import { StationLogo } from "./StationLogo";
import { countryName, t } from "../i18n";
/** Podcast-sized station artwork reuses existing logo transport and exact station actions. */
export function RadioStationGallery(props: {
  stations: readonly Station[];
  selected?: string | undefined;
  loadLogo?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
  onPlay: (station: Station, index: number) => void | Promise<void>;
  onInspect?: ((station: Station) => void) | undefined;
  favourite?: ((station: Station) => boolean) | undefined;
  onFavourite?: ((station: Station) => void) | undefined;
  onAppend?: ((station: Station) => Promise<number>) | undefined;
  queueScope?: object | undefined;
  writable?: boolean | undefined;
  later?: ((station: Station) => boolean) | undefined;
  laterWritable?: boolean | undefined;
  onLater?: ((station: Station) => Promise<void>) | undefined;
}) {
  return (
    <div class="podcast-directory-grid radio-station-gallery">
      <For each={props.stations}>
        {(station, index) => (
          <article
            class="radio-cover-card"
            classList={{ selected: props.selected === station.uuid }}
          >
            <div class="radio-cover cover-corners">
              <button
                class="radio-cover-open"
                aria-label={t("Voir la radio {0}", station.name)}
                onClick={() => props.onInspect?.(station)}
              >
                <StationLogo uuid={station.uuid} image={station.image} load={props.loadLogo} />
              </button>
              <RadioCoverActions
                uuid={station.uuid}
                title={station.name}
                favourite={props.favourite?.(station) ?? false}
                writable={props.writable ?? false}
                later={props.later?.(station)}
                laterWritable={props.laterWritable}
                scope={props.queueScope}
                onPlay={() => props.onPlay(station, index())}
                onAppend={props.onAppend ? () => props.onAppend!(station) : undefined}
                onFavourite={props.onFavourite ? () => props.onFavourite!(station) : undefined}
                onLater={props.onLater ? () => props.onLater!(station) : undefined}
              />
            </div>
            <strong title={station.name}>{station.name}</strong>
            <small>
              {countryName(station.countryCode, station.country)} ·{" "}
              {station.tags || t("Style non renseigné")}
            </small>
            <small>
              {station.codec}
              {station.bitrate ? ` · ${station.bitrate} kbit/s` : ""}
            </small>
          </article>
        )}
      </For>
    </div>
  );
}
