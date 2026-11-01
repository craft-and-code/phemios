import { createSignal, onCleanup } from "solid-js";
import { shiftInterval } from "../library/filtering";
import type { Interval } from "../library/types";

type Edge = 0 | 1;
type Mode = "band" | "paint" | Edge;
type Input = PointerEvent & { currentTarget: HTMLElement };

/** One owned pointer moves a band/bound or paints an inclusive interval from a bin/tick. */
export function createRangeRailDrag(options: {
  track: () => HTMLElement | undefined;
  value: () => Interval;
  domain: () => Interval;
  change: (value: Interval) => void;
}) {
  const [active, setActive] = createSignal<Edge | "both">();
  let held:
    | {
        pointer: number;
        track: HTMLElement;
        x: number;
        left: number;
        width: number;
        range: Interval;
        domain: Interval;
        last: Interval;
        mode: Mode;
        anchor: number;
        edge: Edge | undefined;
      }
    | undefined;

  function cancel() {
    const old = held;
    if (!old) return;
    held = undefined;
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerup", finish, true);
    document.removeEventListener("pointercancel", interrupted, true);
    document.removeEventListener("keydown", keyboard, true);
    window.removeEventListener("blur", cancel);
    window.removeEventListener("resize", cancel);
    if (old.track.hasPointerCapture?.(old.pointer)) old.track.releasePointerCapture(old.pointer);
    setActive(undefined);
  }

  function publish(range: Interval) {
    const drag = held;
    if (!drag || (range[0] === drag.last[0] && range[1] === drag.last[1])) return;
    drag.last = range;
    options.change(range);
  }

  function update(event: PointerEvent) {
    const drag = held;
    if (!drag || event.pointerId !== drag.pointer) return;
    const domain = options.domain(),
      value = options.value(),
      box = drag.track.getBoundingClientRect();
    if (
      box.left !== drag.left ||
      box.width !== drag.width ||
      domain[0] !== drag.domain[0] ||
      domain[1] !== drag.domain[1] ||
      value[0] !== drag.last[0] ||
      value[1] !== drag.last[1]
    ) {
      cancel();
      return;
    }
    event.preventDefault();
    const span = drag.domain[1] - drag.domain[0];
    const delta = ((event.clientX - drag.x) / drag.width) * span;
    if (drag.mode === "band") {
      publish(shiftInterval(drag.range, delta, drag.domain));
      return;
    }
    if (drag.mode === "paint") {
      // A tick's hit box can extend away from its value. A click still selects that exact tick.
      const point =
        event.clientX === drag.x
          ? drag.anchor
          : Math.max(
              drag.domain[0],
              Math.min(
                drag.domain[1],
                Math.round(drag.domain[0] + ((event.clientX - drag.left) / drag.width) * span),
              ),
            );
      setActive(point < drag.anchor ? 0 : 1);
      publish([Math.min(drag.anchor, point), Math.max(drag.anchor, point)]);
      return;
    }
    // Coincident thumbs choose a side only when a rounded value changes, not on pointer jitter.
    if (drag.edge === undefined && Math.round(drag.range[0] + delta) !== drag.range[0])
      drag.edge = delta < 0 ? 0 : 1;
    const edge = drag.edge ?? drag.mode;
    setActive(edge);
    const point = Math.round(drag.range[edge] + delta);
    publish(
      edge === 0
        ? [Math.max(drag.domain[0], Math.min(point, drag.range[1])), drag.range[1]]
        : [drag.range[0], Math.min(drag.domain[1], Math.max(point, drag.range[0]))],
    );
  }

  function move(event: PointerEvent) {
    if (event.pointerId !== held?.pointer) return;
    if (!(event.buttons & 1)) cancel();
    else update(event);
  }
  function finish(event: PointerEvent) {
    if (event.pointerId !== held?.pointer || event.button !== 0) return;
    try {
      update(event);
    } finally {
      cancel();
    }
  }
  function interrupted(event: PointerEvent) {
    if (event.pointerId === held?.pointer) cancel();
  }
  function keyboard(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
  function begin(event: Input, mode: Mode, anchor?: number) {
    const track = options.track(),
      box = track?.getBoundingClientRect();
    if (
      held ||
      event.button !== 0 ||
      event.isPrimary === false ||
      !track ||
      !box ||
      !Number.isFinite(box.width) ||
      box.width <= 0 ||
      !Number.isFinite(event.clientX) ||
      !Number.isFinite(box.left)
    )
      return;
    const domain = options.domain(),
      range = options.value();
    if (mode === "band" && domain[0] === domain[1]) return;
    if (
      mode === "paint" &&
      (anchor === undefined ||
        !Number.isInteger(anchor) ||
        anchor < domain[0] ||
        anchor > domain[1])
    )
      return;
    held = {
      pointer: event.pointerId,
      track,
      x: event.clientX,
      left: box.left,
      width: box.width,
      range: [range[0], range[1]],
      domain: [domain[0], domain[1]],
      last: [range[0], range[1]],
      mode,
      anchor: anchor ?? range[0],
      edge: typeof mode === "number" && range[0] !== range[1] ? mode : undefined,
    };
    document.addEventListener("pointermove", move, { capture: true, passive: false });
    document.addEventListener("pointerup", finish, true);
    document.addEventListener("pointercancel", interrupted, true);
    document.addEventListener("keydown", keyboard, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    // Capture the stationary track, not a bar or thumb that changes as filters update.
    try {
      track.setPointerCapture(event.pointerId);
    } catch {
      /* Continue tracking this pointer in the document. */
    }
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
    setActive(mode === "band" ? "both" : mode === "paint" ? 1 : mode);
    if (mode === "paint") publish([anchor!, anchor!]);
  }
  onCleanup(cancel);
  return {
    start: (event: Input) => begin(event, "band"),
    select: (event: Input, value: number) => begin(event, "paint", value),
    bound: (event: Input, edge: Edge) => begin(event, edge),
    cancel,
    active,
    dragging: () => active() !== undefined,
    painting: () => active() !== undefined && held?.mode === "paint",
  };
}
