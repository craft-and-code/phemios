import { Show } from "solid-js";
import { countryName, t } from "../i18n";
import { RadioNowPlaying } from "./RadioNowPlaying";

const separator = "  •  ";

/** Repeat the current track between headlines within the dial’s continuous loop. */
export function RadioDialTicker(props: {
  track: string | undefined;
  country: string | undefined;
  available: boolean | undefined;
  headlines: readonly string[] | undefined;
  failed: boolean;
}) {
  const headlines = () => (props.country ? (props.headlines ?? []) : []);
  const newsLabel = () => {
    if (!props.country) return;
    if (headlines().length) return t("Actualités · {0}", countryName(props.country, null));
    if (props.available === false) return t("Fil d’actualité indisponible dans cette version.");
    if (props.failed) return t("Les actualités sont indisponibles pour le moment.");
    if (props.headlines) return t("Aucun titre disponible pour ce pays.");
    return t("Chargement des actualités…");
  };
  const title = () => props.track?.trim();
  const parts = () => {
    const track = title();
    const news = [newsLabel(), ...headlines()].filter((item): item is string => !!item);
    if (!track) return news.map((text) => ({ text }));
    const music = { text: track, music: true };
    const [label, ...items] = news;
    return [
      music,
      ...(label ? [{ text: label }] : []),
      ...items.flatMap((text, index) => (index === 0 ? [{ text }] : [music, { text }])),
    ];
  };
  const readingText = () => [title(), newsLabel(), ...headlines()].filter(Boolean).join(separator);
  return (
    <Show when={parts().length}>
      <RadioNowPlaying parts={parts()} separator={separator} readingText={readingText()} />
    </Show>
  );
}
