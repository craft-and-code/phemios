import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "./Icon";
import { radioLogoType } from "../radio/logo-loader";
/** Logos are optional public metadata; loading/refusal never affects a station's audio controls. */
export function StationLogo(props: {
  uuid: string;
  image?: string | undefined;
  load?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
}) {
  let root!: HTMLSpanElement;
  const [visible, setVisible] = createSignal(false),
    [url, setUrl] = createSignal<string>();
  onMount(() => {
    const Observer = root.ownerDocument.defaultView?.IntersectionObserver ?? IntersectionObserver;
    const observer = new Observer(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "100px" },
    );
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  });
  createEffect(() => {
    const uuid = props.uuid;
    setUrl(undefined);
    void props.image;
    const load = props.load;
    if (!visible() || !load) return;
    let active = true,
      held: string | undefined;
    void load(uuid)
      .then((bytes) => {
        if (!active) return;
        const type = radioLogoType(bytes);
        if (!type) return;
        held = URL.createObjectURL(new Blob([bytes], { type }));
        setUrl(held);
      })
      .catch(() => {});
    onCleanup(() => {
      active = false;
      if (held) URL.revokeObjectURL(held);
    });
  });
  return (
    <span
      ref={(element) => {
        root = element;
      }}
      class="station-logo"
      aria-hidden="true"
    >
      <Show when={url()} fallback={<Icon name="radio" />}>
        <img src={url()} alt="" onError={() => setUrl(undefined)} />
      </Show>
    </span>
  );
}
