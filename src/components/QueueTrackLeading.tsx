import { LyricsIcon, lyricsTimingLabel } from "./LyricsIcon";
import { createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { ActivityGlyph } from "./ActivityGlyph";
import { Icon } from "./Icon";
import { LyricsVersionDialog } from "./LyricsVersionDialog";
import type { LyricsVersion } from "../library/lyrics-versions";
/** Align the number with the title and optional lyric acquisition underneath it. */
export function QueueTrackLeading(props: {
  identity?: string;
  position: number;
  total: number;
  available: boolean;
  video?: boolean;
  radio?: boolean;
  synced?: boolean | undefined;
  busy: boolean;
  disabled: boolean;
  versions?: readonly LyricsVersion[] | undefined;
  onChoose?: (candidate: number) => void;
  onAction: () => void | Promise<void>;
}) {
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const [opened, setOpened] = createSignal<readonly LyricsVersion[]>();
  const choices = () => (props.onChoose && props.versions?.length ? props.versions : undefined);
  const label = () =>
    props.busy
      ? t("Arrêter le téléchargement des paroles")
      : choices()
        ? t("Choisir la version des paroles")
        : t("Télécharger les paroles");
  return (
    <div class="queue-track-leading">
      <small class="queue-track-number">
        {props.position}/{props.total}
      </small>
      <Show
        when={!props.video && !props.radio}
        fallback={
          <span
            class="queue-lyrics-track queue-lyrics-retained queue-video-kind"
            role="img"
            aria-label={props.radio ? t("Radio en direct") : t("Vidéo")}
            title={props.radio ? t("Radio en direct") : t("Vidéo")}
          >
            <Icon name={props.radio ? "radio" : "video"} />
          </span>
        }
      >
        <Show
          when={props.available}
          fallback={
            <button
              class="icon-button quiet queue-lyrics-track"
              title={label()}
              aria-label={label()}
              aria-haspopup={!props.busy && choices() ? "dialog" : undefined}
              disabled={props.disabled}
              onClick={async (event) => {
                // Swapping the icon for activity can detach the original SVG target before row delegation.
                event.stopPropagation();
                if (!props.busy && choices()) setOpened(choices());
                else {
                  const cancelled = props.busy,
                    identity = props.identity;
                  await props.onAction();
                  if (
                    alive &&
                    identity === props.identity &&
                    !cancelled &&
                    !props.busy &&
                    !props.disabled &&
                    !props.available &&
                    choices()
                  )
                    setOpened(choices());
                }
              }}
            >
              <Show when={props.busy} fallback={<Icon name="lyrics-download" />}>
                <ActivityGlyph cancellable />
              </Show>
            </button>
          }
        >
          <span
            class="queue-lyrics-track queue-lyrics-retained"
            title={lyricsTimingLabel(props.synced)}
            role="img"
            aria-label={lyricsTimingLabel(props.synced)}
          >
            <LyricsIcon synced={props.synced} />
          </span>
        </Show>
      </Show>
      <Show
        when={
          !props.video &&
          !props.radio &&
          !props.busy &&
          !props.disabled &&
          !props.available &&
          opened() === choices() &&
          choices()
        }
        keyed
      >
        {(versions) => (
          <LyricsVersionDialog
            versions={versions}
            onChoose={(candidate) => {
              setOpened(undefined);
              props.onChoose?.(candidate);
            }}
            onClose={() => setOpened(undefined)}
          />
        )}
      </Show>
    </div>
  );
}
