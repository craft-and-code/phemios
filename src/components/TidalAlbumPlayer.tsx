import { Feedback } from "./Feedback";
import { createPcmParking, type PcmRelay } from "../library/media-pcm";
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
  capture?: PcmRelay | undefined;
  onBack: () => void;
  beforeOpen?: ((current: () => boolean) => Promise<void>) | undefined;
  suspended?: boolean | undefined;
}) {
  const title = createUniqueId();
  const frame = createUniqueId();
  const [visible, setVisible] = createSignal(false);
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let generation = 0;
  let element: HTMLIFrameElement | undefined;
  const enableCapture = () =>
    element?.contentWindow?.postMessage(
      { type: "phemios-pcm-enable", token: props.capture?.token ?? "" },
      "https://embed.tidal.com",
    );
  createEffect(enableCapture);
  const parking = createPcmParking();
  createEffect(() => {
    const capture = props.capture;
    const unregister = capture?.registerPark?.(() =>
      !visible() || !element?.contentWindow
        ? Promise.resolve()
        : parking.park(capture.token, () =>
            element?.contentWindow?.postMessage(
              { type: "phemios-pcm-park", token: capture.token },
              "https://embed.tidal.com",
            ),
          ),
    );
    onCleanup(() => unregister?.());
  });
  const receive = (event: MessageEvent) => {
    if (event.source !== element?.contentWindow || event.origin !== "https://embed.tidal.com")
      return;
    if (event.data?.type === "phemios-pcm-parked") parking.acknowledge(event.data.token);
    if (event.data?.type === "phemios-pcm-ready") enableCapture();
    if (event.data?.type === "phemios-pcm") props.capture?.submit(event.data.packet);
    if (event.data?.type === "phemios-pcm-error" && event.data.token === props.capture?.token)
      props.capture?.error();
  };
  window.addEventListener("message", receive);
  onCleanup(() => {
    generation++;
    parking.dispose();
    window.removeEventListener("message", receive);
  });
  const embed = () => tidalAlbumEmbed(props.id);
  // Managed handoffs retain the frame until PCM suspension is acknowledged.
  const unmanagedAudio = () => !props.beforeOpen && !!props.audioActive;
  createEffect(() => {
    if (unmanagedAudio() || props.suspended) {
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
              disabled={busy() || unmanagedAudio()}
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
                  await props.beforeOpen?.(() => held === generation);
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
            <Feedback error message={error()} />
          </Show>
          <Show when={unmanagedAudio()}>
            <p class="muted">
              {t("Mettez la lecture en cours en pause pour ouvrir le lecteur TIDAL.")}
            </p>
          </Show>
          <div id={frame}>
            <Show when={visible() && !unmanagedAudio()}>
              <iframe
                ref={(node) => {
                  element = node;
                }}
                onLoad={enableCapture}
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
