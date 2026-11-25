import { createEffect, createMemo, onCleanup, onMount } from "solid-js";
import { createFallingPeaks } from "../visualizer/falling-peaks";
/** DOM-only peak animation; existing consumed spectrum remains the sole source of levels. */
export function FrequencyPeaks(props: {
  levels: readonly number[];
  frequencies: readonly number[];
  rate: number;
  position: number;
  reference: string;
  playing: boolean;
  background?: boolean | undefined;
}) {
  const playing = createMemo(() => props.playing);
  const model = createFallingPeaks(),
    nodes: HTMLSpanElement[] = [];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0,
    last = 0,
    lastDraw = 0,
    timerFrame = false;
  const hidden = () => !props.background && document.hidden;
  const cancelFrame = () => {
    if (timerFrame) window.clearTimeout(frame);
    else cancelAnimationFrame(frame);
  };
  const nextFrame = () => {
    timerFrame = props.background === true;
    frame = timerFrame
      ? window.setTimeout(() => tick(performance.now()), 33)
      : requestAnimationFrame(tick);
  };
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
    if (!playing() || hidden() || reduced.matches) {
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
    nextFrame();
  }
  function schedule() {
    cancelFrame();
    frame = 0;
    last = 0;
    if (hidden()) return;
    render();
    if (playing() && !reduced.matches) nextFrame();
  }
  createEffect(() => {
    if (playing()) {
      model.observe(props.levels, props.position, props.reference);
      if (!hidden()) render();
    }
  });
  createEffect(() => {
    void playing();
    schedule();
  });
  onMount(() => {
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    schedule();
    onCleanup(() => {
      cancelFrame();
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
