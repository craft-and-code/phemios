import { AlbumTrackCheckbox } from "./AlbumTrackCheckbox";
import { Icon } from "./Icon";
import { CoverPlayView } from "./CoverPlayView";
import { PlaybackActionsView } from "./PlaybackActionsView";
import { For, Show } from "solid-js";
import { t } from "../i18n";
import { albumVideoTitle, type AlbumVideo } from "../library/album-video-model";
import { fileSize } from "../library/detail-format";
import { TrackDurationTotal } from "./TrackDurationTotal";
import "./AlbumVideos.css";

function duration(ms: number | null) {
  if (ms === null) return "—";
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function AlbumVideosView(props: {
  items: readonly AlbumVideo[];
  audioCount: number;
  excluded?: readonly string[] | undefined;
  onToggle?: (index: number) => void;
  disabled?: boolean;
  onSelect: (index: number) => void;
}) {
  const totalDuration = () =>
    props.items.map((row) => ({ reference: row.id, duration_ms: row.duration_ms }));
  const totalBytes = () => props.items.reduce((total, row) => total + row.bytes, 0);
  return (
    <section class="album-videos">
      <div class="section-heading">
        <div class="album-track-summary">
          <h2>{t("Vidéos")}</h2>
          <TrackDurationTotal tracks={totalDuration()} />
          <small class="track-duration-total" aria-label={t("Poids des vidéos")}>
            {t("Poids")} · {fileSize(totalBytes())}
          </small>
        </div>
      </div>
      <ol class="track-list">
        <For each={props.items}>
          {(video, index) => (
            <li
              class="track-row album-video-row"
              classList={{
                "track-row-album-hidden":
                  !!video.selection_key && props.excluded?.includes(video.selection_key),
              }}
            >
              <div class="track-main-row">
                <div class="track-heading">
                  <Show when={props.excluded && video.selection_key}>
                    <AlbumTrackCheckbox
                      title={albumVideoTitle(video)}
                      hidden={props.excluded?.includes(video.selection_key!) ?? false}
                      disabled={props.disabled ?? false}
                      onToggle={() => props.onToggle?.(index())}
                    />
                  </Show>
                  <div class="track-heading-content">
                    <span class="track-number">{props.audioCount + index() + 1}.</span>
                    <button
                      type="button"
                      class="track-title"
                      onClick={() => props.onSelect(index())}
                    >
                      {albumVideoTitle(video)}
                    </button>
                    <small>{duration(video.duration_ms)}</small>
                    <div class="track-actions">
                      <PlaybackActionsView
                        class="quiet track-play"
                        append={
                          <span class="album-video-symbol" role="img" aria-label={t("Vidéo")}>
                            <Icon name="video" />
                          </span>
                        }
                        play={
                          <CoverPlayView
                            reference={video.id}
                            class="quiet track-play"
                            title={albumVideoTitle(video)}
                            onPlay={async () => {
                              await props.onSelect(index());
                            }}
                          />
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            </li>
          )}
        </For>
      </ol>
    </section>
  );
}
