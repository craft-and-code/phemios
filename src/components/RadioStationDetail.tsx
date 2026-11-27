import { RadioCoverActions } from "./RadioCoverActions";
import { Show, type JSX } from "solid-js";
import type { Station } from "../radio/directory";
import { radioTrackTitle, type RadioTrack } from "../radio/now-playing";
import { trackDuration } from "../library/detail-format";
import { StationLogo } from "./StationLogo";
import { Feedback } from "./Feedback";
import { DetailTitle } from "./DetailTitle";
import { Icon } from "./Icon";
import { countryName, t } from "../i18n";
/** Public directory facts stay distinct from observed stream playback. */
export function RadioStationDetail(props: {
  station: Station;
  track?: RadioTrack | undefined;
  presentation?: JSX.Element;
  streams?: JSX.Element;
  notes?: JSX.Element;
  loadLogo: (uuid: string) => Promise<ArrayBuffer>;
  onBack: () => void;
  onPlay: () => void;
  onAppend: () => Promise<number>;
  favourite: boolean;
  writable: boolean;
  later?: boolean | undefined;
  laterWritable?: boolean | undefined;
  onLater?: (() => Promise<void>) | undefined;
  scope?: object | undefined;
  onFavourite: () => void;
  error?: string | undefined;
  busy?: boolean | undefined;
}) {
  return (
    <section class="radio-station-detail">
      <a
        class="back"
        href="#/radio"
        aria-label={t("Retour aux radios")}
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          props.onBack();
        }}
      >
        <Icon name="back" />
        {t("Radio")}
      </a>
      <div class="album-hero radio-detail-hero">
        <div class="radio-detail-logo cover-corners">
          <StationLogo
            uuid={props.station.uuid}
            image={props.station.image}
            load={props.loadLogo}
          />
          <RadioCoverActions
            uuid={props.station.uuid}
            title={props.station.name}
            favourite={props.favourite}
            writable={props.writable}
            later={props.later}
            laterWritable={props.laterWritable}
            scope={props.scope}
            busy={props.busy}
            onPlay={props.onPlay}
            onAppend={props.onAppend}
            onFavourite={props.onFavourite}
            onLater={props.onLater}
          />
        </div>
        <div class="detail-hero-text">
          <p class="eyebrow">{t("Radio en direct")}</p>
          <DetailTitle title={props.station.name} />

          <div class="radio-detail-facts muted">
            <p class="album-edition-line">
              {countryName(props.station.countryCode, props.station.country)}
              <Show when={props.station.tags}> · {props.station.tags}</Show>
            </p>
            <Show when={props.station.codec || props.station.bitrate}>
              <p class="album-edition-line">
                {props.station.codec}
                <Show when={props.station.codec && props.station.bitrate}> · </Show>
                <Show when={props.station.bitrate}>{props.station.bitrate} kbit/s</Show>
              </p>
            </Show>
            <Show when={props.station.website}>
              {(website) => (
                <p class="album-edition-line">
                  <span>{t("Site Internet")}</span>
                  <a href={website()} target="_blank" rel="noopener noreferrer">
                    {new URL(website()).hostname}
                  </a>
                </p>
              )}
            </Show>
            {props.streams}
          </div>
        </div>
      </div>
      <Show when={props.track}>
        {(track) => {
          const facts = () => {
            const { album, durationSeconds } = track();
            return [album, durationSeconds && trackDuration(durationSeconds * 1000)]
              .filter(Boolean)
              .join(" · ");
          };
          return (
            <section class="radio-current-track">
              <h2>{t("À l’antenne")}</h2>
              <p>
                <strong>{radioTrackTitle(track())}</strong>
              </p>
              <Show when={facts()}>{(value) => <p class="muted">{value()}</p>}</Show>
              <p class="muted">
                {t("Source :")} {track().source === "azuracast" ? "AzuraCast" : "ICY"}
              </p>
            </section>
          );
        }}
      </Show>
      {props.presentation}
      {props.notes}
      <Feedback error persistent message={props.error ?? ""} />
      <p class="muted">
        {t("Source : Radio Browser. Les caractéristiques annoncées dépendent de la station.")}
      </p>
    </section>
  );
}
