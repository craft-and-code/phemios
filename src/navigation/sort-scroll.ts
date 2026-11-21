import { onCleanup } from "solid-js";
import { navigationViewport, restoreElementPosition } from "./scroll-position";

type ControlEvent = { currentTarget: HTMLElement };
type SortPosition = { control: HTMLElement; viewport: HTMLElement; top: number };

/** Preserve pixels, rather than following a reordered row, through the current view's bounded reload. */
export function createSortScrollRetention() {
  let pointer: SortPosition | undefined;
  let keyboard: SortPosition | undefined;
  let held: SortPosition | undefined;
  let cancel = () => {};
  const capture = (control: HTMLElement): SortPosition | undefined => {
    const scope =
      control.closest<HTMLElement>("[data-sort-scope]") ??
      control.closest<HTMLElement>("main,[data-alphabet-viewport]");
    const viewport =
      scope?.querySelector<HTMLElement>("[data-sort-scroll]") ?? navigationViewport(scope);
    if (!viewport) return;
    return held?.control === control && held.viewport === viewport
      ? held
      : { control, viewport, top: viewport.scrollTop };
  };
  onCleanup(() => {
    cancel();
    pointer = undefined;
    keyboard = undefined;
    held = undefined;
  });
  return {
    capture(event: ControlEvent & { key?: string }) {
      if ("key" in event) {
        keyboard =
          event.key === " " || event.key === "Enter" ? capture(event.currentTarget) : undefined;
      } else pointer = capture(event.currentTarget);
    },
    run(event: ControlEvent & { detail: number }, apply: () => void) {
      const saved =
        event.detail > 0 && pointer?.control === event.currentTarget
          ? pointer
          : event.detail === 0 && keyboard?.control === event.currentTarget
            ? keyboard
            : capture(event.currentTarget);
      pointer = undefined;
      keyboard = undefined;
      cancel();
      held = saved;
      apply();
      if (!saved) return;
      let restore = () => {};
      const document = saved.control.ownerDocument;
      const events = ["pointerdown", "wheel", "touchstart"] as const;
      const finish = () => {
        if (held === saved) held = undefined;
        for (const name of events) document?.removeEventListener(name, retire);
      };
      const frame = requestAnimationFrame(() => {
        if (!saved.control.isConnected || !saved.viewport.isConnected) {
          finish();
          return;
        }
        restore = restoreElementPosition(saved.viewport, saved.top, finish, () =>
          saved.control.matches(":disabled") ? false : undefined,
        );
      });
      const retire = () => {
        cancelAnimationFrame(frame);
        restore();
        finish();
      };
      cancel = retire;
      // New input outside the scrollport (for example the source selector) retires this sort too.
      for (const name of events) document?.addEventListener(name, retire, { passive: true });
    },
  };
}
