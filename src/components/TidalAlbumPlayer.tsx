import { createEffect, createSignal, createUniqueId, onCleanup, Show } from "solid-js";
import { tidalAlbumEmbed } from "../library/tidal-embed";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import logo from "../assets/streaming/tidal.png";

/** Mount exactly one provider-owned, cross-origin player after an explicit action. */
export function TidalAlbumPlayer(props: {
  id: string;
  audioActive?: boolean | undefined;
  onBack: () => void;
  beforeOpen?: (() => Promise<void>) | undefined;
  suspended?: boolean | undefined;
}) {
  const title = createUniqueId();
  const frame = createUniqueId();
  const [visible, setVisible] = createSignal(false);
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let generation = 0;
  onCleanup(() => {
    generation++;
  });
  const embed = () => tidalAlbumEmbed(props.id);
  createEffect(() => {
    if (props.audioActive || props.suspended) {
      generation++;
      setVisible(false);
      setBusy(false);
    }
  });
  return (
    <Show when={embed()}>
      {(url) => (
        <section class="tidal-albums tidal-player" aria-labelledby={title}>
          <div class="tidal-albums-header">
            <h2 id={title}>
              <img class="tidal-search-logo" src={logo} alt="" width={753} height={100} />
              {t("Album TIDAL")}
            </h2>
            <ActionButton type="button" icon="back" onClick={props.onBack}>
              {t("Retour aux albums TIDAL")}
            </ActionButton>
          </div>
          <div class="tidal-player-actions">
            <ActionButton
              type="button"
              disabled={props.audioActive || busy()}
              busy={busy()}
              aria-expanded={visible()}
              aria-controls={frame}
              onClick={async () => {
                if (visible()) {
                  generation++;
                  setVisible(false);
                  return;
                }
                const held = ++generation;
                setError("");
                setBusy(true);
                try {
                  await props.beforeOpen?.();
                  if (held === generation && !props.audioActive && !props.suspended)
                    setVisible(true);
                } catch (failure) {
                  if (held === generation) setError(String(failure));
                } finally {
                  if (held === generation) setBusy(false);
                }
              }}
            >
              {visible() ? t("Fermer le lecteur") : t("Afficher le lecteur TIDAL")}
            </ActionButton>
            <a
              class="metadata-link"
              href={`https://tidal.com/browse/album/${props.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("Ouvrir sur TIDAL")} <Icon name="external" />
            </a>
          </div>
          <Show when={error()}>
            <p role="alert" class="error">
              {error()}
            </p>
          </Show>
          <Show when={props.audioActive}>
            <p class="muted">
              {t("Mettez la lecture en cours en pause pour ouvrir le lecteur TIDAL.")}
            </p>
          </Show>
          <div id={frame}>
            <Show when={visible() && !props.audioActive}>
              <iframe
                class="tidal-album-frame"
                title={t("Lecteur d’album TIDAL")}
                src={url()}
                referrerpolicy="no-referrer"
                allow="encrypted-media; fullscreen"
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
              />
            </Show>
          </div>
        </section>
      )}
    </Show>
  );
}
