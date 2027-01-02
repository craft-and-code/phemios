import { Feedback } from "./Feedback";
import type { PcmRelay } from "../library/media-pcm";
import type { MtvMediaControl } from "../mtv/media-control";
import { TelevisionDocument } from "../presentation/TelevisionDocument";
import type { MtvBookmark } from "../mtv/bookmark";
import { MtvVideo, type MtvVideoHost } from "./MtvVideo";
import { Show } from "solid-js";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { StickyHeader } from "./StickyHeader";
import { Icon } from "./Icon";
import { t } from "../i18n";
import { mtvPlaylist, type MtvCatalog } from "../mtv/catalog";
import "./MtvPlayerView.css";
/** Public programme selectors drive only the isolated official video player. */
export function MtvPlayerView(props: {
  catalog?: MtvCatalog | undefined;
  channel: string;
  year?: number | undefined;
  active: boolean;
  paused?: boolean;
  videoWindow?: Window | undefined;
  visible?: boolean;
  bookmark?: MtvBookmark | undefined;
  media?: MtvMediaControl | undefined;
  processedAudio?: boolean | undefined;
  capture?: PcmRelay | undefined;
  displayRevision?: number | undefined;
  onBookmark?: (bookmark: MtvBookmark) => void;
  onPause?: () => void;
  onState?: (state: "playing" | "paused" | "connecting") => void;
  playerHost?: MtvVideoHost | undefined;
  busy: boolean;
  error?: string | undefined;
  onChannel: (value: string) => void;
  onYear: (value: number | undefined) => void;
  onStart: () => void;
  onStop: () => void;
}) {
  const video = (eventWindow?: Window) => (
    <Show
      when={props.active}
      fallback={
        <div class="mtv-idle">
          <Icon name="tv" />
          <p>{props.busy ? t("Préparation du lecteur…") : t("MTV est à l’arrêt.")}</p>
        </div>
      }
    >
      <Show
        when={mtvPlaylist(props.catalog, props.channel, props.year).length}
        fallback={<p role="status">{t("Chargement des programmes MTV…")}</p>}
      >
        <MtvVideo
          ids={mtvPlaylist(props.catalog, props.channel, props.year)}
          host={props.playerHost}
          eventWindow={eventWindow}
          bookmark={props.bookmark}
          media={props.media}
          processedAudio={props.processedAudio}
          capture={props.capture}
          displayRevision={props.displayRevision}
          onBookmark={props.onBookmark}
          paused={props.paused}
          onState={props.onState}
          onResume={props.onStart}
          onPause={props.onPause}
        />
      </Show>
    </Show>
  );
  return (
    <section class="page mtv-page" aria-label="MTV" hidden={props.visible === false}>
      <StickyHeader class="mtv-header">
        <h1 aria-label="MTV">
          <span class="mtv-logo" aria-hidden="true" />
        </h1>
        <div class="mtv-selectors">
          <ChoiceSelect
            label={t("Programme MTV")}
            value={props.year === undefined ? props.channel : "__year"}
            options={[
              { value: "__year", label: t("Par année"), disabled: !props.catalog?.years.length },
              ...(
                props.catalog?.channels ?? [{ value: "1stday", label: "MTV — premier jour" }]
              ).map((channel) => ({ ...channel, label: t(channel.label) })),
            ]}
            onChange={(value) =>
              value === "__year"
                ? props.onYear(props.catalog?.years.at(-1))
                : props.onChannel(value)
            }
          />
          <ChoiceSelect
            label={t("Année MTV")}
            value={props.year ?? ""}
            disabled={!props.catalog?.years.length}
            options={[
              { value: "", label: t("Toutes les années") },
              ...(props.catalog?.years ?? []).map((year) => ({
                value: String(year),
                label: String(year),
              })),
            ]}
            onChange={(value) => props.onYear(value ? Number(value) : undefined)}
          />
          <Show when={props.active && props.onPause}>
            <button
              type="button"
              disabled={props.busy}
              aria-label={t(props.paused ? "Reprendre MTV" : "Mettre MTV en pause")}
              onClick={() => (props.paused ? props.onStart() : props.onPause?.())}
            >
              <Icon name={props.paused ? "play" : "pause"} />
              {t(props.paused ? "Reprendre" : "Pause")}
            </button>
          </Show>
          <button
            type="button"
            disabled={props.busy}
            onClick={() => (props.active ? props.onStop() : props.onStart())}
          >
            <Icon name={props.active ? "stop" : "play"} />
            {props.active ? t("Arrêter") : props.busy ? t("Préparation…") : t("Regarder")}
          </button>
        </div>
      </StickyHeader>
      <Show when={props.error}>
        <Feedback error title="MTV" message={props.error ?? ""} />
      </Show>
      <Show when={props.videoWindow} keyed fallback={video()}>
        {(target) => (
          <TelevisionDocument interactive target={target} title="Phémios · MTV" onReady={() => {}}>
            <main class="mtv-window-video">{video(target)}</main>
          </TelevisionDocument>
        )}
      </Show>
    </section>
  );
}
