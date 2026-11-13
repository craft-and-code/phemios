import { Show } from "solid-js";
import { countryName, t } from "../i18n";
import { RadioNowPlaying } from "./RadioNowPlaying";

/** One dial strip presents the station metadata before the independent RSS headlines. */
export function RadioDialTicker(props: {
  track: string | undefined;
  country: string | undefined;
  available: boolean | undefined;
  headlines: readonly string[] | undefined;
  failed: boolean;
}) {
  const news = () => {
    if (!props.country) return;
    if (props.headlines?.length)
      return [t("Actualités · {0}", countryName(props.country, null)), ...props.headlines].join(
        "  •  ",
      );
    if (props.available === false) return t("Fil d’actualité indisponible dans cette version.");
    if (props.failed) return t("Les actualités sont indisponibles pour le moment.");
    if (props.headlines) return t("Aucun titre disponible pour ce pays.");
    return t("Chargement des actualités…");
  };
  const text = () => [props.track, news()].filter(Boolean).join("  •  ");
  return <Show when={text()}>{(value) => <RadioNowPlaying title={value()} />}</Show>;
}
