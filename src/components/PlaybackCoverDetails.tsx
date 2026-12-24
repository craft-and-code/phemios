import { ShareNowPlayingView } from "./ShareNowPlayingView";
import type { ShareCard } from "../library/share-card";
import { musicEntityLink } from "../library/music-entity";
import { cdReference } from "../cd/model";
import { TrackCreditsView } from "./TrackCreditsView";
import type { TrackCredit, ExternalTrackCredit, CreditStatus } from "../library/track-detail";
import {
  createSignal,
  createEffect,
  createMemo,
  Index,
  Show,
  onCleanup,
  onMount,
  type JSX,
} from "solid-js";
import { ChannelMeters } from "./ChannelMeters";
import type { PlaybackMeterMode } from "../library/playback-meter-preference";
import { Feedback } from "./Feedback";
import { pointerCoverTilt, audioCoverScale } from "../visualizer/cover-tilt";
import { t } from "../i18n";
import "./PlaybackCoverDetails.css";
export interface PlaybackScroll {
  reference: string;
  progress: number;
}
/** Props-only immersive cover, sourced facts and real callback meters; motion is optional. */
export function PlaybackCoverDetails(props: {
  reference: string;
  scroll?:
    { value: PlaybackScroll; publish?: ((value: PlaybackScroll) => void) | undefined } | undefined;
  title: string;
  artist: string;
  artistReference?: string | undefined;
  album: string;
  albumReference?: string | undefined;
  genre?: string | undefined;
  badges?: JSX.Element;
  artwork: JSX.Element;
  image?: string | undefined;
  renderShare?: (card: ShareCard) => JSX.Element;
  facts: readonly { label: string; value: JSX.Element }[];
  credits: readonly TrackCredit[];
  externalCredits?: readonly ExternalTrackCredit[] | undefined;
  creditStatus?: CreditStatus | undefined;
  levels: readonly number[];
  mono: boolean;
  metersAvailable: boolean;
  meterMode?: PlaybackMeterMode;
  ppmLevels?: readonly number[] | undefined;
  playing: boolean;
  clipping?: boolean;
  loading?: boolean;
  error?: string;
}) {
  const shareCard: ShareCard = {
    get title() {
      return props.title;
    },
    get artist() {
      return props.artist;
    },
    get album() {
      return props.album;
    },
    get image() {
      return props.image;
    },
  };
  const [tilt, setTilt] = createSignal({ x: 0, y: 0 });
  const track = createMemo(() => props.reference);
  let viewport: HTMLDivElement | undefined;
  const restoreScroll = () => {
    const shared = props.scroll;
    if (!viewport || !shared || shared.publish) return;
    const progress = shared.value.reference === props.reference ? shared.value.progress : 0;
    viewport.scrollTop =
      Math.max(0, Math.min(1, progress)) * (viewport.scrollHeight - viewport.clientHeight);
  };
  createEffect(() => {
    void props.reference;
    void props.scroll?.value;
    queueMicrotask(restoreScroll);
  });
  onMount(() => {
    const observer = new ResizeObserver(restoreScroll);
    if (viewport?.firstElementChild) observer.observe(viewport.firstElementChild);
    onCleanup(() => observer.disconnect());
  });
  const titleHref = () => {
    const reference = track();
    if (reference.startsWith("radio:")) return "#/radio";
    if (cdReference(reference)) return "#/cd";
    if (reference.startsWith("track:")) return musicEntityLink(reference);
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let hovering = false;
  let alive = true,
    listening = false,
    permissionAsked = false;
  let baseline: { beta: number; gamma: number } | undefined;
  const orientation = (event: DeviceOrientationEvent) => {
    if (
      hovering ||
      reduced.matches ||
      event.beta === null ||
      event.gamma === null ||
      !Number.isFinite(event.beta) ||
      !Number.isFinite(event.gamma)
    )
      return;
    baseline ??= { beta: event.beta, gamma: event.gamma };
    setTilt({
      x: Math.max(-12, Math.min(12, (event.beta - baseline.beta) * 0.5)),
      y: Math.max(-12, Math.min(12, (event.gamma - baseline.gamma) * 0.5)),
    });
  };
  async function enableMotion(gesture = false) {
    if (!alive || listening || reduced.matches) return;
    const type = window.DeviceOrientationEvent as
      (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
    if (!type) return;
    try {
      if (type.requestPermission) {
        if (gesture && permissionAsked) return;
        if (gesture) permissionAsked = true;
        if ((await type.requestPermission()) !== "granted") {
          permissionAsked = true;
          return;
        }
      }
      if (!alive || reduced.matches) return;
      window.addEventListener("deviceorientation", orientation);
      listening = true;
    } catch {
      /* Optional sensor refusal leaves pointer motion available without a warning panel. */
    }
  }
  createEffect(() => {
    void track();
    baseline = undefined;
    setTilt({ x: 0, y: 0 });
  });
  const accessibility = () => {
    if (reduced.matches) {
      window.removeEventListener("deviceorientation", orientation);
      listening = false;
      setTilt({ x: 0, y: 0 });
    } else void enableMotion();
  };
  onMount(() => {
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || reduced.matches) return;
      hovering = true;
      setTilt(
        pointerCoverTilt(event.clientX, event.clientY, window.innerWidth, window.innerHeight),
      );
    };
    const leave = () => {
      hovering = false;
      setTilt({ x: 0, y: 0 });
    };
    const activate = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") hovering = false;
      void enableMotion(true);
    };
    window.addEventListener("pointermove", move, { passive: true, capture: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    window.addEventListener("pointerdown", activate, { passive: true, capture: true });
    onCleanup(() => {
      window.removeEventListener("pointermove", move, true);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
      window.removeEventListener("pointerdown", activate, true);
    });
    void enableMotion();
    reduced.addEventListener("change", accessibility);
  });
  onCleanup(() => {
    alive = false;
    window.removeEventListener("deviceorientation", orientation);
    reduced.removeEventListener("change", accessibility);
  });
  return (
    <div
      class="playback-cover-host"
      ref={(node) => {
        viewport = node;
      }}
      onScroll={(event) => {
        const node = event.currentTarget,
          extent = node.scrollHeight - node.clientHeight;
        if (extent > 0)
          props.scroll?.publish?.({
            reference: props.reference,
            progress: node.scrollTop / extent,
          });
      }}
    >
      <div class="playback-cover-details">
        <div class="playback-cover-left">
          <div class="playback-cover-artwork-area">
            <div class="playback-cover-perspective">
              <div
                class="playback-large-cover"
                style={{
                  transform: `rotateX(${tilt().x}deg) rotateY(${tilt().y}deg)`,
                }}
              >
                <div
                  class="playback-cover-pulse"
                  style={{
                    transform: `scale(${audioCoverScale(props.levels, props.playing && props.metersAvailable && !reduced.matches)})`,
                  }}
                >
                  {props.artwork}
                </div>
              </div>
            </div>
          </div>
          <ChannelMeters
            levels={props.levels}
            mode={props.meterMode ?? "rms-peak"}
            ppmLevels={props.ppmLevels}
            mono={props.mono}
            available={props.metersAvailable}
            clipping={props.clipping ?? false}
          />
        </div>
        <section class="playback-cover-information">
          <p class="eyebrow">{t("EN ÉCOUTE")}</p>
          <h1>
            <Show when={props.title && titleHref()} fallback={props.title}>
              {(href) => <a href={href()}>{props.title}</a>}
            </Show>
          </h1>
          <h2>
            <Show when={props.artist && props.artistReference} fallback={props.artist}>
              {(reference) => <a href={musicEntityLink(reference())}>{props.artist}</a>}
            </Show>
          </h2>
          <div class="playback-cover-summary">
            <Show when={props.album}>
              <p class="playback-cover-album">
                <Show when={props.albumReference} fallback={props.album}>
                  {(reference) => <a href={musicEntityLink(reference())}>{props.album}</a>}
                </Show>
              </p>
            </Show>
            <Show when={props.genre}>
              <p class="playback-cover-genre">{props.genre}</p>
            </Show>
            {props.badges}
          </div>
          {props.renderShare?.(shareCard) ?? <ShareNowPlayingView {...shareCard} />}
          <Show when={props.loading}>
            <p role="status">{t("Chargement des informations…")}</p>
          </Show>
          <Feedback error message={props.error ?? ""} />
          <dl class="playback-signal-facts">
            <Index each={props.facts}>
              {(fact) => (
                <div>
                  <dt>{fact().label}</dt>
                  <dd>{fact().value}</dd>
                </div>
              )}
            </Index>
          </dl>
          <Show when={props.credits.length || props.externalCredits !== undefined}>
            <h3>{t("Crédits")}</h3>
            <TrackCreditsView
              compact
              credits={props.credits}
              externalCredits={props.externalCredits}
              creditStatus={props.creditStatus}
            />
          </Show>
        </section>
      </div>
    </div>
  );
}
