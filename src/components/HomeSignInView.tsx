import { createEffect, on, Show } from "solid-js";
import { AccountAccessState } from "./AccountAccessState";
/**
 * Open the existing dialog after restoration/logout settles, without resetting a form already open.
 * The page beneath keeps an explicit way back after the dialog is cancelled.
 */
export function HomeSignInView(props: { ready: boolean; opened: boolean; onConnect: () => void }) {
  createEffect(
    on(
      () => props.ready,
      (ready) => {
        if (ready && !props.opened) props.onConnect();
      },
    ),
  );
  return (
    <Show when={props.ready}>
      <AccountAccessState anonymous onConnect={props.onConnect} />
    </Show>
  );
}
