import { useLibrary } from "../library/context";
import { discogsLabelLogo } from "../library/discogs-label-logo";
import { LabelLogoView } from "./LabelLogoView";
import { createEffect, createSignal, onCleanup, onMount, untrack } from "solid-js";
import { referenceSource } from "../library/sources";

/** Only a positively advertised logo uses the source-qualified shared resident/disk cache. */
export function LabelLogo(props: {
  reference: string;
  name: string;
  available?: boolean | undefined;
  large?: boolean;
}) {
  const library = useLibrary();
  const [visible, setVisible] = createSignal(false);
  let root!: HTMLSpanElement;
  onMount(() => {
    if (typeof IntersectionObserver !== "function") return setVisible(true);
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting), {
      root: root.closest("[data-navigation-scroll], main"),
      rootMargin: "320px 0px",
    });
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  });
  createEffect(() => {
    const ref = props.reference;
    if (!visible() || props.available !== true || !library.sessionFor(ref)) return;
    if (!library.publicSnapshot(referenceSource(ref))) return;
    onCleanup(untrack(() => library.prioritizeVisibleArtwork(ref, ["logo"])));
  });
  return (
    <LabelLogoView
      element={(element) => {
        root = element;
      }}
      name={props.name}
      large={props.large ?? false}
      url={
        props.available === true
          ? library.image(props.reference, "logo")
          : discogsLabelLogo(props.reference, library.sessionFor(props.reference))?.url
      }
    />
  );
}
