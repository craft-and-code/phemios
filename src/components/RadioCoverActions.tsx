import { Show } from "solid-js";
import { CoverFavouriteButton } from "./CoverFavouriteButton";
import { CoverPlayView } from "./CoverPlayView";
import { QueueAppendView } from "./QueueAppendView";
import { ListenLaterButtonView } from "./ListenLaterButtonView";
/** Station artwork follows the same four corners and retained personal actions as catalogue covers. */
export function RadioCoverActions(props: {
  uuid: string;
  title: string;
  favourite: boolean;
  writable: boolean;
  later?: boolean | undefined;
  laterWritable?: boolean | undefined;
  busy?: boolean | undefined;
  scope?: object | undefined;
  onPlay: () => void | Promise<void>;
  onAppend?: (() => Promise<number>) | undefined;
  onFavourite?: (() => void | Promise<void>) | undefined;
  onLater?: (() => Promise<void>) | undefined;
}) {
  return (
    <>
      <CoverPlayView
        reference={props.uuid}
        title={props.title}
        disabled={props.busy}
        onPlay={async () => {
          await props.onPlay();
        }}
      />
      <Show when={props.onAppend}>
        <QueueAppendView
          reference={props.uuid}
          title={props.title}
          class="cover-play play-action cover-queue-append"
          scope={props.scope}
          onAppend={() => props.onAppend!()}
        />
      </Show>
      <Show when={props.onFavourite}>
        <CoverFavouriteButton
          title={props.title}
          selected={props.favourite}
          disabled={!props.writable}
          onToggle={() => props.onFavourite?.()}
        />
      </Show>
      <Show when={props.onLater}>
        <ListenLaterButtonView
          title={props.title}
          selected={props.later ?? false}
          disabled={!props.laterWritable}
          onToggle={props.onLater!}
        />
      </Show>
    </>
  );
}
