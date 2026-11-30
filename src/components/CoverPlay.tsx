import { ListenLaterButton } from "./ListenLaterButton";
import { Switch, Match, Show } from "solid-js";
import { CircularPlaybackActionsView } from "./CircularPlaybackActionsView";
import { QueueAppend } from "./QueueAppend";
import { PlaybackActionsView } from "./PlaybackActionsView";
import { useLibrary } from "../library/context";
import { CoverPlayView } from "./CoverPlayView";
import { PersonalCoverAnnotation } from "./PersonalCoverAnnotation";
/** Covers share their corner actions; detail circles retain their existing action clusters. */
export function CoverPlay(props: {
  reference: string;
  listenLaterReference?: string;
  title: string;
  class?: string;
  disabled?: boolean;
  append?: boolean | "badge" | undefined;
  detail?: boolean;
  bookmark?: boolean;
  withFavourite?: boolean | undefined;
  label?: string;
  onPlay?: (() => void | Promise<void>) | undefined;
}) {
  const library = useLibrary();
  const play = () => (
    <CoverPlayView
      reference={props.reference}
      title={props.title}
      class={props.class}
      variant={props.detail ? "detail" : "cover"}
      label={props.label}
      disabled={
        props.disabled || !library.player.canStart(props.reference) || library.player.busy()
      }
      onPlay={async () => {
        if (props.onPlay) await props.onPlay();
        else await library.player.startReference(props.reference);
      }}
    />
  );
  return (
    <>
      <Show
        when={
          props.bookmark !== false &&
          !props.detail &&
          props.append !== true &&
          /^(artist|release|track|label):/.test(props.listenLaterReference ?? props.reference)
        }
      >
        <ListenLaterButton
          reference={props.listenLaterReference ?? props.reference}
          title={props.title}
        />
      </Show>
      <Switch fallback={play()}>
        <Match when={props.append === "badge"}>
          <CircularPlaybackActionsView
            play={play()}
            append={
              <QueueAppend
                reference={props.reference}
                title={props.title}
                disabled={props.disabled}
              />
            }
          />
        </Match>
        <Match when={props.append === true}>
          <PlaybackActionsView
            class={props.class}
            append={
              <QueueAppend
                reference={props.reference}
                title={props.title}
                class={`cover-play ${props.class ?? ""}`}
                disabled={props.disabled}
              />
            }
            play={play()}
          />
        </Match>
      </Switch>
      <Show when={!props.detail && props.append === undefined}>
        <QueueAppend
          reference={props.reference}
          title={props.title}
          class="cover-play play-action cover-queue-append"
          disabled={props.disabled}
        />
      </Show>
      <Show when={props.withFavourite}>
        <PersonalCoverAnnotation
          mode="favourites"
          reference={props.reference}
          title={props.title}
          favourite={false}
        />
      </Show>
    </>
  );
}
