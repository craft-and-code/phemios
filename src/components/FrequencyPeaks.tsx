import { createEffect, onCleanup, onMount } from "solid-js";
import { createFallingPeaks } from "../visualizer/falling-peaks";
/** DOM-only peak animation; existing consumed spectrum remains the sole source of levels. */
export function FrequencyPeaks(props: {
  levels: readonly number[];
  frequencies: readonly number[];
  rate: number;
  position: number;
  reference: string;
  playing: boolean;
}) {
  const model = createFallingPeaks(),
    nodes: HTMLSpanElement[] = [];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0,
    last = 0,
    lastDraw = 0;
  function render() {
    model.step(0).forEach((r, i) => {
      const node = nodes[i];
      if (!node) return;
      node.style.bottom = `${r.height * 100}%`;
      node.style.opacity = String(r.opacity);
    });
  }
  function tick(now: number) {
    frame = 0;
    if (!props.playing || document.hidden || reduced.matches) {
      last = 0;
      return;
    }
    const elapsed = last ? Math.min(100, now - last) / 1000 : 0;
    last = now;
    model.step(elapsed);
    if (now - lastDraw >= 33) {
      lastDraw = now;
      render();
    }
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (document.hidden) return;
    render();
    if (props.playing && !reduced.matches) frame = requestAnimationFrame(tick);
  }
  createEffect(() => {
    if (props.playing) {
      model.observe(props.levels, props.position, props.reference);
      if (!document.hidden) render();
    }
  });
  createEffect(() => {
    void props.playing;
    schedule();
  });
  onMount(() => {
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    schedule();
    onCleanup(() => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", schedule);
      reduced.removeEventListener("change", schedule);
    });
  });
  return (
    <div class="frequency-peaks">
      {Array.from({ length: 24 }, (_, i) => (
        <span classList={{ "band-unavailable": (props.frequencies[i] ?? 0) >= props.rate * 0.45 }}>
          <i
            class="frequency-crest"
            ref={(el) => {
              nodes[i] = el;
            }}
          />
        </span>
      ))}
    </div>
  );
}
