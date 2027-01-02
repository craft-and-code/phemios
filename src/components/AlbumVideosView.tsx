import { AlbumTrackCheckbox } from "./AlbumTrackCheckbox";
import { Icon } from "./Icon";
import { CoverPlayView } from "./CoverPlayView";
import { PlaybackActionsView } from "./PlaybackActionsView";
import { createMemo, For, Show } from "solid-js";
import { t } from "../i18n";
import { albumVideoTitle, outsideAlbumRun, type AlbumVideo } from "../library/album-video-model";
import { AlbumStorage } from "./AlbumStorage";
import { QueueAppendView } from "./QueueAppendView";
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
  onAppend: (index: number) => Promise<number>;
  appendReason?: string | undefined;
  scope?: object | undefined;
}) {
  const isExcluded = (video: AlbumVideo) => outsideAlbumRun(video, props.excluded);
  const included = createMemo(() => props.items.filter((video) => !isExcluded(video)));
  const durations = (items: readonly AlbumVideo[]) =>
    items.map((row) => ({ reference: row.id, duration_ms: row.duration_ms }));
  const bytes = (items: readonly AlbumVideo[]) =>
    items.reduce((total, row) => total + row.bytes, 0);
  return (
    <section class="album-videos">
      <div class="section-heading">
        <div class="album-track-summary">
          <h2>{t("Vidéos")}</h2>
          <div class="album-track-totals">
            <div class="album-track-total-row">
              <TrackDurationTotal tracks={durations(props.items)} />
              <AlbumStorage
                bytes={bytes(props.items)}
                label={t("Poids total des vidéos")}
                title={t("Taille des fichiers vidéo source.")}
              />
            </div>
            {/* Reserve the subtotal row so exclusions do not move the heading or clips. */}
            <div
              class="album-track-total-row"
              style={{ visibility: included().length < props.items.length ? "visible" : "hidden" }}
              aria-hidden={included().length === props.items.length}
            >
              <TrackDurationTotal
                tracks={durations(included())}
                showEmpty
                label={t("Durée des vidéos incluses")}
              />
              <AlbumStorage
                bytes={bytes(included())}
                label={t("Poids des vidéos incluses")}
                title={t("Taille des fichiers vidéo source.")}
              />
            </div>
          </div>
        </div>
      </div>
      <ol class="track-list">
        <For each={props.items}>
          {(video, index) => (
            <li
              class="track-row album-video-row"
              classList={{
                "track-row-album-hidden": isExcluded(video),
              }}
            >
              <div class="track-main-row">
                <div class="track-heading">
                  <Show when={props.excluded && video.selection_key && !video.listed_as_tracks}>
                    <AlbumTrackCheckbox
                      title={albumVideoTitle(video)}
                      hidden={isExcluded(video)}
                      disabled={props.disabled ?? false}
                      onToggle={() => props.onToggle?.(index())}
                    />
                  </Show>
                  <div class="track-heading-content">
                    <span class="track-number">
                      {video.listed_as_tracks ? "" : `${props.audioCount + index() + 1}.`}
                    </span>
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
                          <>
                            <span class="album-video-symbol" role="img" aria-label={t("Vidéo")}>
                              <Icon name="video" />
                            </span>
                            <QueueAppendView
                              reference={video.id}
                              title={albumVideoTitle(video)}
                              scope={props.scope}
                              reason={props.appendReason}
                              onAppend={() => props.onAppend(index())}
                            />
                          </>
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
