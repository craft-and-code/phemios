import { onCleanup, onMount, Show, type JSX } from "solid-js";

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
    const intersection = new IntersectionObserver(
      ([entry]) => observe(reference, entry?.isIntersecting === true),
      { rootMargin: "100px" },
    );
    intersection.observe(root);
    onCleanup(() => {
      intersection.disconnect();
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
