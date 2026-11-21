import { For, Show, type JSX } from "solid-js";
import type { CatalogTrack } from "../library/track-page";
import { sourceLabel, type SourceId } from "../library/sources";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { EmptyState } from "./EmptyState";
import { Pagination } from "./Pagination";
import { t } from "../i18n";
import "./ExcludedAlbumTracksView.css";
/** Paged omission management presents server facts; inclusion writes belong to its host adapter. */
export function ExcludedAlbumTracksView(props: {
  source: SourceId;
  sources: readonly SourceId[];
  connected: boolean;
  rows: readonly CatalogTrack[];
  total: number;
  offset: number;
  pending: boolean;
  error: string;
  onSource: (source: SourceId) => void;
  onRefresh: () => void;
  onOffset: (offset: number) => void;
  inclusion: (track: CatalogTrack) => JSX.Element;
}) {
  return (
    <section class="settings-card excluded-album-tracks">
      <div class="section-heading">
        <h2>{t("Pistes exclues")}</h2>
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
          "Retrouvez les pistes décochées et recochez-les pour les réinclure dans la lecture de leur album et les ajouts groupés. Les fichiers audio restent inchangés.",
        )}
      </p>
      <Show when={props.sources.length > 1}>
        <div class="choices" aria-label={t("Bibliothèque des pistes exclues")}>
          <For each={props.sources}>
            {(source) => (
              <button
                type="button"
                aria-pressed={props.source === source}
                onClick={() => props.onSource(source)}
              >
                {sourceLabel(source)}
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show
        when={props.connected}
        fallback={
          <p class="notice">{t("Connectez-vous pour accéder aux données de votre compte.")}</p>
        }
      >
        <Show when={props.pending}>
          <PageLoader inline label={t("Chargement des pistes exclues…")} />
        </Show>
        <Show when={props.error}>
          <Feedback error persistent message={props.error} />
          <ActionButton icon="refresh" disabled={props.pending} onClick={props.onRefresh}>
            {t("Réessayer")}
          </ActionButton>
        </Show>
        <Show when={!props.pending && !props.error}>
          <Show
            when={props.rows.length}
            fallback={
              <EmptyState icon="list">
                {t("Aucune piste exclue dans cette bibliothèque.")}
              </EmptyState>
            }
          >
            <ol class="track-list">
              <For each={props.rows}>
                {(track) => (
                  <li class="track-row">
                    <div class="track-main-row">
                      <div class="track-heading">
                        {props.inclusion(track)}
                        <div class="track-heading-content">
                          <a
                            class="track-title"
                            title={track.title}
                            href={`#/track/${encodeURIComponent(track.reference)}`}
                          >
                            {track.title}
                          </a>
                          <small
                            class="excluded-track-album"
                            title={track.album_title ?? t("Piste sans album")}
                          >
                            <Show when={track.release} fallback={t("Piste sans album")}>
                              {(release) => (
                                <a href={`#/album/${encodeURIComponent(release())}`}>
                                  {track.album_title ?? t("Album")}
                                </a>
                              )}
                            </Show>
                          </small>
                        </div>
                      </div>
                    </div>
                  </li>
                )}
              </For>
            </ol>
            <Show when={props.total > 50}>
              <Pagination
                offset={props.offset}
                size={50}
                total={props.total}
                count={props.rows.length}
                busy={props.pending}
                onOffset={props.onOffset}
              />
            </Show>
          </Show>
        </Show>
      </Show>
    </section>
  );
}
