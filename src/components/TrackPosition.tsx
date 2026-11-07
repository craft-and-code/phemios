import { For, Show } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
import { musicEntityLink } from "../library/music-entity";

type Target = { reference: string; title: string };

/** Keep the current track number and its adjacent album links on the same row. */
export function TrackPosition(props: {
  album: Target;
  track: number | null;
  disc?: number | null | undefined;
  previous?: Target | undefined;
  next?: Target | undefined;
}) {
  return (
    <div class="track-position">
      <a class="track-position-album" href={musicEntityLink(props.album.reference)}>
        {props.album.title}
      </a>
      <div class="track-position-index">
        <span class="track-position-number">
          <Show when={props.disc !== undefined}>
            {t("· CD")} {props.disc ?? "?"}{" "}
          </Show>
          {t("· Piste")} {props.track ?? "?"}
        </span>
        <Show when={props.previous || props.next}>
          <div class="track-navigation">
            <For each={["previous", "next"] as const}>
              {(direction) => {
                const label = () =>
                  t(direction === "previous" ? "Piste précédente" : "Piste suivante");
                return (
                  <Show
                    when={props[direction]}
                    fallback={
                      <button type="button" class="icon-button quiet" aria-label={label()} disabled>
                        <Icon name={direction} />
                      </button>
                    }
                  >
                    {(track) => (
                      <a
                        class="icon-button quiet"
                        href={musicEntityLink(track().reference)}
                        aria-label={label()}
                        aria-keyshortcuts={direction === "previous" ? "ArrowLeft" : "ArrowRight"}
                        title={track().title}
                      >
                        <Icon name={direction} />
                      </a>
                    )}
                  </Show>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
