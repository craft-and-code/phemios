import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

const tickerGap = 24;
const pixelsPerSecond = 42;

/** Scroll the stream announcement across the dial and reveal the full text on demand. */
export function RadioNowPlaying(props: {
  parts: readonly { text: string; music?: boolean }[];
  separator: string;
  readingText: string;
}) {
  let viewport!: HTMLDivElement;
  let text!: HTMLSpanElement;
  let track!: HTMLDivElement;
  const [measure, setMeasure] = createSignal({ width: 0, text: 0 });
  const [expanded, setExpanded] = createSignal(false);
  const [reduced, setReduced] = createSignal(false);
  const [drag, setDrag] = createSignal<{
    pointerId: number;
    x: number;
    animation: Animation | undefined;
  }>();
  const still = () => expanded() || reduced();
  const distance = () => measure().text + tickerGap;
  const copies = createMemo(() => {
    const { width, text } = measure();
    // Keep enough copies to fill the viewport even for a very short station title.
    const count = !still() && width && text ? Math.ceil(width / distance()) : 0;
    return Array.from({ length: count }, (_, index) => index);
  });
  const draggable = () => (still() ? measure().text > measure().width : copies().length > 0);

  function startDrag(event: PointerEvent) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      drag() ||
      !draggable() ||
      (still() && event.pointerType === "touch")
    )
      return;
    viewport.setPointerCapture(event.pointerId);
    setDrag({
      pointerId: event.pointerId,
      x: event.clientX,
      animation: still() ? undefined : track.getAnimations()[0],
    });
  }

  function moveDrag(event: PointerEvent) {
    const current = drag();
    if (current?.pointerId !== event.pointerId) return;
    const delta = current.x - event.clientX;
    current.x = event.clientX;
    scrollText(delta, current.animation);
  }

  function scrollText(delta: number, animation: Animation | undefined) {
    if (!delta) return;
    if (still()) {
      viewport.scrollLeft += delta;
      return;
    }
    if (!animation || typeof animation.currentTime !== "number") return;
    // Seek the existing loop, wrapping in both directions without restarting it.
    const duration = (distance() / pixelsPerSecond) * 1000;
    const next = (animation.currentTime + (delta / pixelsPerSecond) * 1000) % duration;
    animation.currentTime = next < 0 ? next + duration : next;
  }

  function scrollWithKeys(event: KeyboardEvent) {
    const delta = event.key === "ArrowLeft" ? -48 : event.key === "ArrowRight" ? 48 : 0;
    if (!delta || !draggable() || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    scrollText(delta, still() ? undefined : track.getAnimations()[0]);
  }

  function endDrag(event: PointerEvent) {
    if (drag()?.pointerId === event.pointerId) setDrag(undefined);
  }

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
  function Parts() {
    return (
      <Index each={props.parts}>
        {(part, index) => (
          <>
            {index > 0 ? props.separator : ""}
            <span classList={{ "radio-ticker-music": part().music }}>{part().text}</span>
          </>
        )}
      </Index>
    );
  }
  return (
    <div class="radio-now-playing" classList={{ "radio-now-playing-static": still() }}>
      <div
        class="radio-now-playing-viewport"
        classList={{ "is-draggable": draggable(), "is-dragging": !!drag() }}
        title={still() ? props.readingText : undefined}
        role="region"
        aria-label={t("Texte du cadran radio")}
        tabIndex={draggable() ? 0 : undefined}
        onKeyDown={scrollWithKeys}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        ref={(element) => {
          viewport = element;
        }}
      >
        <span class="sr-only" dir="auto">
          {props.readingText}
        </span>
        <div
          class="radio-now-playing-track"
          ref={(element) => (track = element)}
          classList={{ "radio-now-playing-scroll": copies().length > 0 }}
          style={{
            "column-gap": `${tickerGap}px`,
            "--radio-title-distance": `-${distance()}px`,
            "--radio-title-duration": `${distance() / pixelsPerSecond}s`,
          }}
        >
          <span ref={(element) => (text = element)} dir="auto" aria-hidden="true">
            <Parts />
          </span>
          <For each={copies()}>
            {() => (
              <span aria-hidden="true" dir="auto">
                <Parts />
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
