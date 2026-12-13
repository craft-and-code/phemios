import { createEffect, createSignal, Show } from "solid-js";
import type {
  createPresentation,
  PresentationKind,
  PresentationContent,
} from "../presentation/controller";
import { ReceiverButton } from "./ReceiverDialog";
import { PresentationDialog } from "./PresentationDialog";
/** Receiver presentation uses the same controller independently of its library host. */
export function PresentationControlView(props: {
  mode: PresentationKind;
  directAirplay?: boolean | undefined;
  share: ReturnType<typeof createPresentation>;
  onPresent: () => void | Promise<void>;
  withLabel?: boolean | undefined;
}) {
  let trigger!: HTMLSpanElement;
  const share = props.share,
    [opened, setOpened] = createSignal(false),
    [attempted, setAttempted] = createSignal<number>();
  const failure = () => (share.kind() === props.mode ? share.error() : "");
  const begin = (replace = false, content: PresentationContent = "video", airplayAac = false) => {
    const rect = trigger.getBoundingClientRect();
    const pending = share.begin(
      props.mode,
      props.onPresent,
      replace,
      props.mode === "airplay"
        ? {
            x: Math.max(0, Math.min(1, (rect.left + rect.width / 2) / window.innerWidth)),
            y: Math.max(0, Math.min(1, (rect.top + rect.height / 2) / window.innerHeight)),
          }
        : undefined,
      content,
      ...(airplayAac ? [true] : []),
    );
    setAttempted(share.attempt());
    void pending;
  };
  createEffect(() => {
    if (failure() && attempted() === share.attempt()) {
      setAttempted(undefined);
      setOpened(true);
    }
  });
  return (
    <span
      ref={(element) => {
        trigger = element;
      }}
      class="presentation-control"
    >
      <ReceiverButton
        receiver={props.mode === "chromecast" ? "Chromecast" : "AirPlay"}
        active={share.active() && share.kind() === props.mode}
        withLabel={props.withLabel}
        onOpen={() => {
          setOpened(true);
          if (
            (props.mode === "chromecast" || props.directAirplay) &&
            !share.active() &&
            !failure() &&
            (share.kind() !== props.mode || (!share.canForgetAirplay() && !share.pairingRequired()))
          )
            void share.discover(props.mode);
        }}
      />
      <Show when={opened()}>
        <PresentationDialog
          mode={props.mode}
          directAirplay={props.directAirplay}
          share={share}
          onPresent={props.onPresent}
          onClose={() => setOpened(false)}
          onBegin={begin}
        />
      </Show>
    </span>
  );
}
