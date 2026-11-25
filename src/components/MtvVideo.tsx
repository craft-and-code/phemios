import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { youtubePlaylistUrl } from "../mtv/catalog";
import { t } from "../i18n";
/** The isolated public-video frame owns the official API; no remote executable enters the account page. */
export interface MtvVideoHost {
  open: () => Promise<string>;
  close: (url: string) => Promise<unknown>;
}
export function MtvVideo(props: { ids: readonly string[]; host?: MtvVideoHost | undefined }) {
  const native = !!props.host,
    [src, setSrc] = createSignal(native ? "" : youtubePlaylistUrl(props.ids)),
    [error, setError] = createSignal(""),
    [blocked, setBlocked] = createSignal(false),
    [skipping, setSkipping] = createSignal(false);
  let frame: HTMLIFrameElement | undefined,
    alive = true,
    opened = "",
    ready = false;
  const send = (type = "phemios-mtv-load") => {
    if (frame?.contentWindow && src())
      frame.contentWindow.postMessage({ type, ids: props.ids }, new URL(src()).origin);
  };
  onMount(() => {
    if (!native) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== frame?.contentWindow || !src() || event.origin !== new URL(src()).origin)
        return;
      if (event.data?.type === "phemios-mtv-ready" && !ready) {
        ready = true;
        send();
      }
      if (event.data?.type === "phemios-mtv-error")
        setError(
          t("Le lecteur YouTube a refusé la lecture (code {0}).", String(event.data.detail)),
        );
      if (event.data?.type === "phemios-mtv-skipping") setSkipping(true);
      if (event.data?.type === "phemios-mtv-blocked") setBlocked(true);
      if (event.data?.type === "phemios-mtv-playing") {
        setBlocked(false);
        setSkipping(false);
        setError("");
      }
    };
    window.addEventListener("message", receive);
    onCleanup(() => window.removeEventListener("message", receive));
    void props
      .host!.open()
      .then((url) => {
        opened = url;
        if (alive) setSrc(url);
        else void props.host!.close(url);
      })
      .catch((failure) => {
        if (alive) setError(String(failure));
      });
  });
  createEffect(() => {
    void props.ids;
    setError("");
    setBlocked(false);
    setSkipping(false);
    if (native && ready) send();
    else if (!native) setSrc(youtubePlaylistUrl(props.ids));
  });
  onCleanup(() => {
    alive = false;
    if (opened) void props.host!.close(opened).catch(() => {});
  });
  return (
    <div class="mtv-video">
      <Show when={src()} fallback={<p role="status">{t("Préparation du lecteur…")}</p>}>
        <iframe
          ref={(element) => {
            frame = element;
          }}
          title="MTV · YouTube"
          src={src()}
          class="mtv-frame"
          sandbox="allow-scripts allow-same-origin allow-presentation"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media; presentation; remote-playback"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        />
      </Show>
      <Show when={blocked()}>
        <button type="button" onClick={() => send("phemios-mtv-play")}>
          {t("Lancer la lecture")}
        </button>
      </Show>
      <p
        class="mtv-video-status muted"
        classList={{ error: !!error() }}
        role={error() ? "alert" : "status"}
      >
        {error() || (skipping() ? t("Clip indisponible. Passage au suivant…") : "")}
      </p>
    </div>
  );
}
