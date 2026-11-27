import { createEffect, on } from "solid-js";
/** Open the existing dialog after restoration/logout settles, without resetting a form already open. */
export function HomeSignInView(props: { ready: boolean; opened: boolean; onConnect: () => void }) {
  createEffect(
    on(
      () => props.ready,
      (ready) => {
        if (ready && !props.opened) props.onConnect();
      },
    ),
  );
  return null;
}
