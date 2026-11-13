import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

const tickerGap = 24;
const pixelsPerSecond = 42;

/** Scroll the stream announcement across the dial and reveal the full text on demand. */
export function RadioNowPlaying(props: { title: string }) {
  let viewport!: HTMLDivElement;
  let text!: HTMLSpanElement;
  const [measure, setMeasure] = createSignal({ width: 0, text: 0 });
  const [expanded, setExpanded] = createSignal(false);
  const [reduced, setReduced] = createSignal(false);
  const still = () => expanded() || reduced();
  const distance = () => measure().text + tickerGap;
  const copies = createMemo(() => {
    const { width, text } = measure();
    // Keep enough copies to fill the viewport even for a very short station title.
    const count = !still() && width && text ? Math.ceil(width / distance()) : 0;
    return Array.from({ length: count }, (_, index) => index);
  });
  onMount(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const preference = () => setReduced(motion.matches);
    preference();
    motion.addEventListener("change", preference);
    const observer = new ResizeObserver(() =>
      setMeasure({ width: viewport.clientWidth, text: text.getBoundingClientRect().width }),
    );
    observer.observe(viewport);
    observer.observe(text);
    onCleanup(() => {
      observer.disconnect();
      motion.removeEventListener("change", preference);
    });
  });
  return (
    <div class="radio-now-playing" classList={{ "radio-now-playing-static": still() }}>
      <div
        class="radio-now-playing-viewport"
        title={still() ? props.title : undefined}
        tabIndex={still() && measure().text > measure().width ? 0 : undefined}
        ref={(element) => {
          viewport = element;
        }}
      >
        <div
          class="radio-now-playing-track"
          classList={{ "radio-now-playing-scroll": copies().length > 0 }}
          style={{
            "column-gap": `${tickerGap}px`,
            "--radio-title-distance": `-${distance()}px`,
            "--radio-title-duration": `${distance() / pixelsPerSecond}s`,
          }}
        >
          <span ref={(element) => (text = element)} dir="auto">
            {props.title}
          </span>
          <For each={copies()}>
            {() => (
              <span aria-hidden="true" dir="auto">
                {props.title}
              </span>
            )}
          </For>
        </div>
      </div>
      <Show when={!reduced()}>
        <button
          type="button"
          class="icon-button quiet"
          aria-label={t("Suspendre le défilement du cadran")}
          aria-pressed={expanded()}
          onClick={() => setExpanded(!expanded())}
        >
          <Icon name={expanded() ? "play" : "pause"} />
        </button>
      </Show>
    </div>
  );
}
