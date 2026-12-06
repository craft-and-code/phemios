import { Feedback } from "./Feedback";
import { createPcmParking, type PcmRelay } from "../library/media-pcm";
import type { MtvMediaControl } from "../mtv/media-control";
import { readMtvBookmark, type MtvBookmark } from "../mtv/bookmark";
import { prepareMtvRelay } from "../mtv/window-relay-loader";
import { createEffect, createSignal, untrack, onCleanup, onMount, on, Show } from "solid-js";
import { youtubePlaylistUrl } from "../mtv/catalog";
import { t } from "../i18n";
/** The isolated public-video frame owns the official API; no remote executable enters the account page. */
export interface MtvVideoHost {
  open: () => Promise<string>;
  close: (url: string) => Promise<unknown>;
}
export function MtvVideo(props: {
  ids: readonly string[];
  bookmark?: MtvBookmark | undefined;
  media?: MtvMediaControl | undefined;
  processedAudio?: boolean | undefined;
  capture?: PcmRelay | undefined;
  displayRevision?: number | undefined;
  onBookmark?: ((bookmark: MtvBookmark) => void) | undefined;
  eventWindow?: Window | undefined;
  host?: MtvVideoHost | undefined;
  paused?: boolean | undefined;
  onState?: ((state: "playing" | "paused" | "connecting") => void) | undefined;
  onResume?: (() => void) | undefined;
  onPause?: (() => void) | undefined;
}) {
  let initialBookmark = untrack(() => props.bookmark);
  const native = !!props.host,
    [src, setSrc] = createSignal(""),
    [error, setError] = createSignal(""),
    [blocked, setBlocked] = createSignal(false),
    [skipping, setSkipping] = createSignal(false);
  let frame: HTMLIFrameElement | undefined,
    alive = true,
    opened = "",
    ready = false,
    intent = 0;
  const contextWindow = props.eventWindow ?? window;
  const post = (message: unknown) => {
    if (!frame?.contentWindow || !src()) return;
    if (contextWindow !== window)
      contextWindow.postMessage({ type: "phemios-mtv-forward", message }, "*");
    else frame.contentWindow.postMessage(message, new URL(src()).origin);
  };
  const applyCapture = () => {
    if (native && ready) post({ type: "phemios-mtv-capture", token: props.capture?.token ?? "" });
  };
  createEffect(applyCapture);
  const send = (type = "phemios-mtv-load") => {
    applyCapture();
    const bookmark = type === "phemios-mtv-load" ? initialBookmark : undefined;
    post(
      native
        ? {
            type,
            ids: [...props.ids],
            paused: !!props.paused,
            intent,
            ...(bookmark ? { bookmark } : {}),
          }
        : {
            event: "command",
            func: type === "phemios-mtv-pause" ? "pauseVideo" : "playVideo",
            args: [],
          },
    );
    if (type === "phemios-mtv-load") initialBookmark = undefined;
  };
  const parking = createPcmParking();
  createEffect(() => {
    const capture = props.capture;
    const unregister = capture?.registerPark?.(() =>
      !native || !ready
        ? Promise.resolve()
        : parking.park(capture.token, () =>
            post({ type: "phemios-mtv-park", token: capture.token }),
          ),
    );
    onCleanup(() => unregister?.());
  });
  let appliedMedia: MtvMediaControl | undefined;
  let appliedProcessed: boolean | undefined;
  const applyMedia = () => {
    const media = props.media,
      processed = !!props.processedAudio;
    if (
      (media === appliedMedia && processed === appliedProcessed) ||
      !frame?.contentWindow ||
      !src() ||
      (native && !ready)
    )
      return;
    const volume = processed ? 1 : media?.volume;
    if (volume !== undefined)
      post(
        native
          ? { type: "phemios-mtv-volume", value: volume, intent }
          : JSON.stringify({ event: "command", func: "setVolume", args: [volume * 100] }),
      );
    if (media?.seek && media.seek !== appliedMedia?.seek)
      post(
        native
          ? { type: "phemios-mtv-seek", id: media.seek.id, position: media.seek.position, intent }
          : JSON.stringify({ event: "command", func: "seekTo", args: [media.seek.position, true] }),
      );
    appliedMedia = media;
    appliedProcessed = processed;
  };
  createEffect(applyMedia);
  onMount(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame?.contentWindow || !src() || event.origin !== new URL(src()).origin)
        return;
      let data = event.data;
      if (!native && typeof data === "string" && data.length < 65536) {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!native && data?.event === "onStateChange") {
        const status =
          data.info === 1
            ? "playing"
            : data.info === 2
              ? "paused"
              : data.info === 3
                ? "connecting"
                : undefined;
        if (status) props.onState?.(status);
        if (status === "playing" || status === "paused") applyMedia();
        if (status === "playing" && props.paused) {
          send("phemios-mtv-pause");
          props.onResume?.();
        }
      }
      if (
        native &&
        Number.isSafeInteger(data?.intent) &&
        data.intent < intent &&
        data.type !== "phemios-mtv-ready"
      )
        return;
      if (data?.type === "phemios-mtv-ready" && !ready) {
        if (data.detail !== 3) {
          setError(t("Redémarrez Phémios avec le lecteur MTV mis à jour."));
          props.onPause?.();
          props.onState?.("paused");
          return;
        }
        ready = true;
        send();
        applyMedia();
      }
      if (data?.type === "phemios-mtv-pcm-parked") parking.acknowledge(data.detail);
      if (data?.type === "phemios-mtv-pcm") props.capture?.submit(data.detail);
      if (data?.type === "phemios-mtv-pcm-error" && data.detail === props.capture?.token)
        props.capture?.error();
      if (data?.type === "phemios-mtv-error")
        setError(t("Le lecteur YouTube a refusé la lecture (code {0}).", String(data.detail)));
      if (data?.type === "phemios-mtv-skipping") setSkipping(true);
      if (data?.type === "phemios-mtv-blocked") setBlocked(true);
      if (data?.type === "phemios-mtv-pause-requested") props.onPause?.();
      if (data?.type === "phemios-mtv-resume-requested") props.onResume?.();
      if (data?.type === "phemios-mtv-bookmark") {
        const bookmark = readMtvBookmark(data.detail, props.ids);
        if (bookmark) props.onBookmark?.(bookmark);
      }
      if (data?.type === "phemios-mtv-paused") props.onState?.("paused");
      if (data?.type === "phemios-mtv-buffering") props.onState?.("connecting");
      if (data?.type === "phemios-mtv-playing") {
        props.onState?.("playing");
        if (props.paused) send("phemios-mtv-pause");
        setBlocked(false);
        setSkipping(false);
        setError("");
      }
    };
    contextWindow.addEventListener("message", receive);
    onCleanup(() => contextWindow.removeEventListener("message", receive));
    void (async () => {
      if (contextWindow !== window) await prepareMtvRelay(contextWindow);
      if (!alive) return;
      if (!native) {
        send(props.paused ? "phemios-mtv-pause" : "phemios-mtv-play");
        return;
      }
      return props.host!.open();
    })()
      .then((url) => {
        if (!url) return;
        opened = url;
        if (alive) setSrc(url);
        else void props.host!.close(url);
      })
      .catch((failure) => {
        if (alive) setError(String(failure));
      });
  });
  // One command per transition: selecting a year must not also replay the retired clip.
  createEffect(
    on([() => props.ids, () => props.paused, () => props.displayRevision], (next, previous) => {
      const changed =
        !previous ||
        next[0].length !== previous[0].length ||
        next[0].some((id, index) => id !== previous[0][index]);
      intent++;
      if (changed) {
        setError("");
        setBlocked(false);
        setSkipping(false);
      }
      if (native) {
        if (ready)
          send(
            changed ? "phemios-mtv-load" : props.paused ? "phemios-mtv-pause" : "phemios-mtv-play",
          );
      } else if (changed) {
        setSrc(youtubePlaylistUrl(props.ids, initialBookmark));
        initialBookmark = undefined;
      } else if (src()) send(props.paused ? "phemios-mtv-pause" : "phemios-mtv-play");
    }),
  );
  onCleanup(() => {
    alive = false;
    parking.dispose();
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
          onLoad={() => {
            if (!native) {
              post({ event: "listening", id: "phemios-mtv" });
              post({ event: "command", func: "addEventListener", args: ["onStateChange"] });
              send(props.paused ? "phemios-mtv-pause" : "phemios-mtv-play");
            }
          }}
          src={src()}
          class="mtv-frame"
          sandbox="allow-scripts allow-same-origin allow-presentation"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media; presentation; remote-playback"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        />
      </Show>
      <Show when={blocked()}>
        <button
          type="button"
          onClick={() => (props.onResume ? props.onResume() : send("phemios-mtv-play"))}
        >
          {t("Lancer la lecture")}
        </button>
      </Show>
      <Feedback error title="MTV" message={error()} />
      <p class="mtv-video-status muted" classList={{ error: !!error() }} role="status">
        {!error() && skipping() ? t("Clip indisponible. Passage au suivant…") : ""}
      </p>
    </div>
  );
}
