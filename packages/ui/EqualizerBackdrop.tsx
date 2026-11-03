import { createMemo, createEffect, onCleanup, onMount, untrack } from "solid-js";
import { createDustPainter } from "./dust-painter";
/** Decorative telemetry only; no audio processing or second analyser is created. */
export interface EqualizerAudio {
  playing: boolean;
  levels: readonly number[];
}
/** A bounded resident dust field behind the EQ. Pause, hidden views and reduced motion stop its clock. */
export function EqualizerBackdrop(props: { audio?: EqualizerAudio | undefined }) {
  const paint = createDustPainter();
  let canvas!: HTMLCanvasElement,
    frame = 0,
    last = 0,
    lastDraw = 0,
    clock = 0;
  let width = 0,
    height = 0,
    color = "",
    mounted = false,
    visible = true;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const playing = createMemo(() => Boolean(props.audio?.playing));
  const running = () =>
    playing() && visible && width > 0 && height > 0 && !document.hidden && !reduced.matches;
  function draw() {
    if (!width || !height || document.hidden) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * ratio),
      h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    paint(
      ctx,
      width,
      height,
      clock,
      reduced.matches ? [] : (props.audio?.levels ?? []),
      color,
      0,
      0,
    );
  }
  function refresh() {
    if (!mounted || document.hidden) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    color = getComputedStyle(canvas).getPropertyValue("--accent").trim() || "#d8f36a";
    draw();
  }
  function tick(time: number) {
    frame = 0;
    if (!running()) {
      last = 0;
      return;
    }
    clock += last ? Math.min(100, time - last) / 1000 : 0;
    last = time;
    if (time - lastDraw >= 33) {
      lastDraw = time;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    if (!mounted) return;
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    refresh();
    if (running()) frame = requestAnimationFrame(tick);
  }
  createEffect(() => {
    void playing();
    untrack(schedule);
  });
  onMount(() => {
    mounted = true;
    const resize = new ResizeObserver(schedule);
    resize.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      schedule();
    });
    intersection.observe(canvas);
    // Theme tokens are host-owned; observing the root avoids a Phémios-specific event contract.
    const theme = new MutationObserver(refresh);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class", "data-theme"],
    });
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    schedule();
    onCleanup(() => {
      mounted = false;
      visible = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      reduced.removeEventListener("change", schedule);
    });
  });
  return <canvas ref={canvas} class="equalizer-dust" aria-hidden="true" />;
}
