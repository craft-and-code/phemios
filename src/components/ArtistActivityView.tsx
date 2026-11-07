import { Show } from "solid-js";
import { t, locale } from "../i18n";
import { creditSourceLink } from "../library/track-detail";
import { artistActivityLabel, type ArtistActivity } from "../library/artist-activity";
/** Show the explicit person/group life-span answer as an attributed cached source fact. */
export function ArtistActivityView(props: { activity?: ArtistActivity | undefined }) {
  const source = () => creditSourceLink("artist", props.activity?.sourceId ?? "");
  const title = () =>
    props.activity?.fetchedAt
      ? t(
          "Information MusicBrainz récupérée le {0}",
          new Date(props.activity.fetchedAt * 1000).toLocaleDateString(locale()),
        )
      : props.activity
        ? t("selon MusicBrainz")
        : t("Le statut d’activité n’est pas renseigné dans les données disponibles.");
  return (
    <Show when={artistActivityLabel(props.activity)}>
      {(label) => (
        <span class="artist-activity" title={title()}>
          <span classList={{ "artist-activity-active": label() === t("Actif") }}>{label()}</span>
          <Show when={props.activity}>
            <small class="muted">
              <Show when={source()} fallback={t("selon MusicBrainz")}>
                {(href) => (
                  <>
                    {t("selon")}{" "}
                    <a href={href()} target="_blank" rel="noreferrer">
                      MusicBrainz
                    </a>
                  </>
                )}
              </Show>
            </small>
          </Show>
        </span>
      )}
    </Show>
  );
}
