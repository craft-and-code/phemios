import { IconButton } from "../../packages/ui/IconButton";
import { QueueAppendView } from "./QueueAppendView";
import { For, Show } from "solid-js";
import type { Station } from "../radio/directory";
import { StationLogo } from "./StationLogo";
import { CoverPlayView } from "./CoverPlayView";
import { Icon } from "./Icon";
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
}) {
  return (
    <div class="podcast-directory-grid radio-station-gallery">
      <For each={props.stations}>
        {(station, index) => (
          <article
            class="radio-cover-card"
            classList={{ selected: props.selected === station.uuid }}
          >
            <div class="radio-cover">
              <button
                class="radio-cover-open"
                aria-label={t("Voir la radio {0}", station.name)}
                onClick={() => props.onInspect?.(station)}
              >
                <StationLogo uuid={station.uuid} image={station.image} load={props.loadLogo} />
              </button>
              <div class="radio-cover-actions">
                <Show when={props.onFavourite}>
                  <IconButton
                    icon={
                      <>
                        <Icon name="heart" />
                        <Show when={props.favourite?.(station)}>
                          <Icon name="heart-minus" class="cover-removal-icon" />
                        </Show>
                      </>
                    }
                    class="icon-button cover-play radio-favourite"
                    aria-pressed={props.favourite?.(station) ?? false}
                    label={
                      props.favourite?.(station)
                        ? t("Retirer {0} des radios favorites", station.name)
                        : t("Ajouter {0} aux radios favorites", station.name)
                    }
                    disabled={!props.writable}
                    onClick={() => props.onFavourite?.(station)}
                  />
                </Show>
                <CoverPlayView
                  reference={station.uuid}
                  title={station.name}
                  onPlay={async () => {
                    await props.onPlay(station, index());
                  }}
                />
                <Show when={props.onAppend}>
                  <QueueAppendView
                    reference={station.uuid}
                    title={station.name}
                    class="cover-play radio-queue-add"
                    scope={props.queueScope}
                    onAppend={() => props.onAppend?.(station) ?? Promise.resolve(0)}
                  />
                </Show>
              </div>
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
