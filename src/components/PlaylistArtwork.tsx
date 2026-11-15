import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { Icon } from "./Icon";
/** Aède supplies at most four distinct editions in playlist order; absent evidence keeps the glyph. */
export function PlaylistArtwork(props: {
  covers?: readonly (string | undefined)[] | undefined;
  observe?: (() => (() => void) | undefined) | undefined;
}) {
  let root!: HTMLSpanElement;
  const [visible, setVisible] = createSignal(false);
  onMount(() => {
    if (!props.observe) return;
    if (typeof IntersectionObserver !== "function") return setVisible(true);
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting === true),
      { rootMargin: "100px" },
    );
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  });
  createEffect(() => {
    if (!visible()) return;
    const release = props.observe?.();
    if (release) onCleanup(release);
  });
  return (
    <span
      ref={(element) => {
        root = element;
      }}
      class="playlist-artwork"
      data-count={props.covers?.length ?? 0}
      aria-hidden="true"
    >
      <Show when={props.covers?.length} fallback={<Icon name="playlist" />}>
        <For each={props.covers}>
          {(cover) => {
            const [failed, setFailed] = createSignal(false);
            return (
              <span class="playlist-artwork-tile">
                <Show when={cover && !failed()} fallback={<Icon name="disc" />}>
                  <img
                    src={cover}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={() => setFailed(true)}
                  />
                </Show>
              </span>
            );
          }}
        </For>
      </Show>
    </span>
  );
}
