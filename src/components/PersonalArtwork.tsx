import { onCleanup, onMount, Show, type JSX } from "solid-js";
import { observeArtwork } from "../library/artwork-visibility";

/** Register a card with the view's shared artwork queue while it is near the viewport. */
export function PersonalArtwork(props: {
  reference: string;
  observe?: ((reference: string, visible: boolean) => void) | undefined;
  children: JSX.Element;
}) {
  let root: HTMLDivElement | undefined;
  onMount(() => {
    if (!props.observe || !root) return;
    const reference = props.reference;
    const observe = props.observe;
    const stop = observeArtwork(root, (visible) => observe(reference, visible));
    onCleanup(() => {
      stop();
      observe(reference, false);
    });
  });
  return (
    <Show when={props.observe} fallback={props.children}>
      <div
        class="personal-artwork"
        ref={(element) => {
          root = element;
        }}
      >
        {props.children}
      </div>
    </Show>
  );
}
