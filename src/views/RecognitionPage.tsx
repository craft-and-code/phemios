import { Feedback } from "../components/Feedback";
import { createEffect, For, Match, on, Show, Switch } from "solid-js";
import { Icon } from "../components/Icon";
import { t } from "../i18n";
import {
  recognitionURL,
  recognizedAlbumHref,
  songRecognitionEnabled,
  type RecognitionState,
} from "../library/track-recognition";
import "./RecognitionPage.css";

const errors = {
  recognition_busy: "Une identification est déjà en cours. Réessayez dans un instant.",
  recognition_unavailable:
    "L’identification est disponible dans Phémios pour macOS 12 ou une version ultérieure.",
  permission_denied:
    "Autorisez Phémios à utiliser le micro dans Réglages Système → Confidentialité et sécurité → Microphone.",
  microphone_unavailable:
    "Le micro est indisponible. Vérifiez l’entrée audio dans les réglages du Mac.",
  service_error:
    "ShazamKit est indisponible. Vérifiez la connexion et l’activation du service pour Phémios.",
} as const;

export function RecognitionPage(props: {
  available: boolean;
  state: RecognitionState;
  onStart: () => void;
  onCancel: () => void;
}) {
  const result = () => (props.state.kind === "result" ? props.state : undefined);
  const pending = () => props.state.kind === "listening" || !!(result() && !result()?.albums);
  let heading: HTMLHeadingElement | undefined;
  let cancel: HTMLButtonElement | undefined;
  createEffect(
    on(
      () => props.state.kind,
      (kind, previous) => {
        if (kind === "listening") cancel?.focus({ preventScroll: true });
        else if (previous === "listening") heading?.focus({ preventScroll: true });
      },
    ),
  );
  return (
    <section class="page recognition-page" aria-labelledby="recognition-title">
      <h1
        id="recognition-title"
        tabIndex={-1}
        ref={(element) => {
          heading = element;
        }}
      >
        {t("Identifier un morceau")}
      </h1>
      <Show
        when={props.available}
        fallback={
          <p>
            {t(
              songRecognitionEnabled
                ? errors.recognition_unavailable
                : "L’identification des morceaux est temporairement désactivée.",
            )}
          </p>
        }
      >
        <div class="recognition-card settings-card">
          <Switch>
            <Match when={props.state.kind === "idle"}>
              <p>{t("Faites jouer quelques secondes de musique près du micro de votre Mac.")}</p>
            </Match>
            <Match when={props.state.kind === "listening"}>
              <p role="status" class="recognition-listening">
                <span class="spinner" aria-hidden="true" /> {t("Écoute avec ShazamKit…")}
              </p>
            </Match>
            <Match when={props.state.kind === "no_match"}>
              <p role="status">{t("Aucun morceau reconnu. Réessayez près de la source du son.")}</p>
            </Match>
            <Match when={props.state.kind === "error" && props.state.error}>
              {(error) => <Feedback error message={t(errors[error()])} />}
            </Match>
            <Match when={result()}>
              {(row) => (
                <div class="recognition-result">
                  <div class="recognition-artwork real-art">
                    <Show
                      when={recognitionURL(row().track.artwork, (host) =>
                        host.endsWith(".mzstatic.com"),
                      )}
                      fallback={<Icon name="disc" />}
                    >
                      {(url) => <img src={url()} alt="" referrerPolicy="no-referrer" />}
                    </Show>
                  </div>
                  <div>
                    <h2>{row().track.title}</h2>
                    <Show when={row().track.artist}>
                      <p>{row().track.artist}</p>
                    </Show>
                    <p class="muted" role="status">
                      {t(
                        row().albums === undefined
                          ? "Recherche de l’album dans Aède…"
                          : row().incomplete
                            ? "La recherche dans Aède est incomplète."
                            : !row().albums?.length
                              ? "Aucun album correspondant dans la bibliothèque."
                              : "Album retrouvé dans la bibliothèque.",
                      )}
                    </p>
                    <div class="recognition-actions">
                      <For each={row().albums}>
                        {(album) => (
                          <a
                            class="phemios-button action-button"
                            href={recognizedAlbumHref(album.reference)}
                          >
                            {row().albums?.length === 1 ? t("Ouvrir l’album") : album.label}
                          </a>
                        )}
                      </For>
                      <Show
                        when={recognitionURL(
                          row().track.appleMusic,
                          (host) => host === "music.apple.com",
                        )}
                      >
                        {(url) => (
                          <a
                            class="phemios-button action-button"
                            href={url()}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("Voir sur Apple Music")} <Icon name="external" />
                          </a>
                        )}
                      </Show>
                    </div>
                  </div>
                </div>
              )}
            </Match>
          </Switch>
          <div class="recognition-actions">
            <Show
              when={pending()}
              fallback={
                <button type="button" onClick={props.onStart} class="primary">
                  <Icon name="recognition" />
                  {t(
                    props.state.kind === "idle"
                      ? "Démarrer l’écoute"
                      : "Identifier un autre morceau",
                  )}
                </button>
              }
            >
              <button
                type="button"
                ref={(element) => {
                  cancel = element;
                }}
                onClick={() => {
                  props.onCancel();
                  heading?.focus({ preventScroll: true });
                }}
              >
                {t("Annuler")}
              </button>
            </Show>
          </div>
        </div>
      </Show>
    </section>
  );
}
