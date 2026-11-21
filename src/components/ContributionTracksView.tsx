import { For, Show } from "solid-js";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** Optional per-card track links leave edition navigation and playback untouched. */
export function ContributionTracksView(props: {
  tracks: readonly { reference: string; title: string }[];
  loading?: boolean;
  error?: string;
  onOpen: (open: boolean) => void;
}) {
  return (
    <details
      class="artist-contribution-tracks"
      onToggle={(event) => props.onOpen(event.currentTarget.open)}
    >
      <summary>{t("Pistes concernées")}</summary>
      <Show when={props.loading}>
        <p role="status">{t("Chargement…")}</p>
      </Show>
      <Feedback error message={props.error ?? ""} />
      <Show when={!props.loading && !props.error}>
        <Show
          when={props.tracks.length}
          fallback={<p class="muted">{t("Aucun crédit par piste renseigné.")}</p>}
        >
          <ul>
            <For each={props.tracks}>
              {(track) => (
                <li>
                  <a class="metadata-link" href={`#/track/${encodeURIComponent(track.reference)}`}>
                    {track.title}
                  </a>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </details>
  );
}
