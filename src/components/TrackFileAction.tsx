import { Show } from "solid-js";
import { createLocalFileReveal } from "../library/local-file-reveal";
import { Feedback } from "./Feedback";
import { TrackFileButton } from "./TrackFileButton";

/** Offer the file action in the track header for the active local owner. */
export function TrackFileAction(props: { reference: string }) {
  const action = createLocalFileReveal(() => props.reference);
  return (
    <Show when={action.available()}>
      <TrackFileButton busy={action.busy()} onReveal={action.reveal} />
      <Feedback error message={action.error()} onClose={action.dismissError} />
    </Show>
  );
}
