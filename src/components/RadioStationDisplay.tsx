import { Show, type JSX } from "solid-js";
import { countryName, t } from "../i18n";
import type { Station } from "../radio/directory";
import { Icon } from "./Icon";
import { StationLogo } from "./StationLogo";
/** The tuner label and logo share the same selected station; the host owns network and transport actions. */
export function RadioStationDisplay(props: {
  station: Station | undefined;
  position?: number | undefined;
  status?: string | undefined;
  loadLogo?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
  children?: JSX.Element;
}) {
  return (
    <div class="radio-display">
      <Show when={props.station} fallback={<Icon name="radio" />}>
        {(station) => (
          <StationLogo uuid={station().uuid} image={station().image} load={props.loadLogo} />
        )}
      </Show>
      <div>
        <small>
          {props.status === "playing"
            ? t("EN ÉCOUTE")
            : props.status === "connecting"
              ? t("Connexion du flux audio…")
              : props.status === "paused"
                ? t("En pause")
                : props.position === undefined
                  ? t("Radio Internet")
                  : `${t("RADIO INTERNET · STATION")} ${String(props.position).padStart(2, "0")}`}
        </small>
        <strong>{props.station?.name}</strong>
        <span>
          {countryName(props.station?.countryCode, props.station?.country ?? null)} ·{" "}
          {props.station?.codec || t("Format inconnu")}
          {props.station?.bitrate ? ` · ${props.station.bitrate} kbit/s` : ""}
        </span>
      </div>
      {props.children}
    </div>
  );
}
