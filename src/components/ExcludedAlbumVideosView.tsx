import { For, Show } from "solid-js";
import { t } from "../i18n";
import type { ExcludedVideoAlbum } from "../library/excluded-album-videos-model";
import { EXCLUDED_VIDEO_PAGE_SIZE } from "../library/excluded-album-videos-model";
import { albumVideoTitle } from "../library/album-video-model";
import { ActionButton } from "./ActionButton";
import { AlbumTrackCheckbox } from "./AlbumTrackCheckbox";
import { EmptyState } from "./EmptyState";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { Pagination } from "./Pagination";
import "./ExcludedAlbumTracksView.css";
/** Page by affected album, preserving each clip's server-owned identity and reversible omission. */
export function ExcludedAlbumVideosView(props: {
  connected: boolean;
  items: readonly ExcludedVideoAlbum[];
  total: number;
  offset: number;
  pending: boolean;
  error: string;
  disabled: boolean;
  onRefresh: () => void;
  onOffset: (offset: number) => void;
  onInclude: (reference: string, id: string) => void;
}) {
  return (
    <section class="settings-card excluded-album-tracks">
      <div class="section-heading">
        <h2>{t("Vidéos exclues")}</h2>
        <ActionButton
          icon="refresh"
          busy={props.pending}
          disabled={!props.connected || props.pending}
          onClick={props.onRefresh}
        >
          {t("Actualiser")}
        </ActionButton>
      </div>
      <p class="muted">
        {t(
          "Recochez une vidéo pour la réinclure dans la lecture de son album et les ajouts groupés. Les fichiers restent inchangés.",
        )}
      </p>
      <Show
        when={props.connected}
        fallback={
          <p class="notice">{t("Connectez-vous pour accéder aux données de votre compte.")}</p>
        }
      >
        <Show when={props.pending}>
          <PageLoader inline label={t("Chargement des vidéos exclues…")} />
        </Show>
        <Feedback error persistent message={props.error} />
        <Show when={!props.pending}>
          <Show
            when={props.items.length}
            fallback={
              !props.error && (
                <EmptyState icon="film">
                  {t("Aucune vidéo exclue dans cette bibliothèque.")}
                </EmptyState>
              )
            }
          >
            <For each={props.items}>
              {(album) => (
                <div>
                  <h3>
                    <a href={`#/album/${encodeURIComponent(album.reference)}`}>{album.title}</a>
                  </h3>
                  <ol class="track-list">
                    <For each={album.items}>
                      {(video) => (
                        <li class="track-row">
                          <div class="track-main-row">
                            <div class="track-heading">
                              <AlbumTrackCheckbox
                                hidden
                                disabled={props.disabled}
                                title={albumVideoTitle(video)}
                                onToggle={() =>
                                  props.onInclude(album.reference, video.selection_key ?? video.id)
                                }
                              />
                              <div class="track-heading-content">
                                <a
                                  class="track-title"
                                  title={video.name}
                                  href={`#/album/${encodeURIComponent(album.reference)}`}
                                >
                                  {albumVideoTitle(video)}
                                </a>
                              </div>
                            </div>
                          </div>
                        </li>
                      )}
                    </For>
                  </ol>
                </div>
              )}
            </For>
          </Show>
          <Show when={props.total > EXCLUDED_VIDEO_PAGE_SIZE}>
            <Pagination
              offset={props.offset}
              size={EXCLUDED_VIDEO_PAGE_SIZE}
              total={props.total}
              count={Math.min(EXCLUDED_VIDEO_PAGE_SIZE, props.total - props.offset)}
              busy={props.pending}
              onOffset={props.onOffset}
            />
          </Show>
        </Show>
      </Show>
    </section>
  );
}
