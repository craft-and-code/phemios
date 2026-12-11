/** A viewport can grow after a route renders its asynchronous catalogue. */
export interface ScrollPositionTarget {
  maximum: () => number;
  move: (top: number) => void;
  changed: (retry: () => void) => () => void;
  interrupted: (cancel: () => void) => () => void;
  expire: (cancel: () => void) => () => void;
  align?: () => boolean | undefined;
  ready?: () => boolean;
  heightConfirmed?: () => boolean;
}

/** Restore when reachable; user input, expiry or navigation retires pending work. */
export function restorePosition(
  target: ScrollPositionTarget,
  top: number,
  finish?: () => void,
): () => void {
  const wanted = Number.isFinite(top) ? Math.max(0, Math.min(2 ** 24, top)) : 0;
  const cleanups: (() => void)[] = [];
  let active = true;
  function cancel() {
    if (!active) return;
    active = false;
    for (const cleanup of cleanups.splice(0)) cleanup();
    finish?.();
  }
  function attempt() {
    if (!active) return;
    const maximum = Math.max(0, target.maximum());
    target.move(Math.min(wanted, maximum));
    if (target.ready?.() === false) return;
    const aligned = target.align?.();
    if (
      aligned === true ||
      (aligned === undefined && (maximum >= wanted || target.heightConfirmed?.()))
    )
      cancel();
  }
  function subscribe(start: () => () => void) {
    if (!active) return;
    const cleanup = start();
    if (active) cleanups.push(cleanup);
    else cleanup();
  }
  subscribe(() => target.changed(attempt));
  subscribe(() => target.interrupted(cancel));
  subscribe(() => target.expire(cancel));
  attempt();
  return cancel;
}

/** Measure the viewport and its direct children; also retry when a loader or target row arrives. */
export function restoreElementPosition(
  element: HTMLElement,
  top: number,
  finish?: () => void,
  align?: () => boolean | undefined,
): () => void {
  const shell = element.closest("main") ?? element;
  return restorePosition(
    {
      maximum: () => element.scrollHeight - element.clientHeight,
      ...(align && { align }),
      ready: () =>
        !(top > 0 || align) ||
        !shell.querySelector(
          ".page-loader:not(.page-loader-inline, .scroll-restore-loader .page-loader), " +
            ".artist-page[data-discography-loading], [data-navigation-loading]",
        ),
      heightConfirmed: () => !!shell.querySelector("[data-navigation-height-confirmed]"),
      move: (value) => element.scrollTo({ top: value, behavior: "instant" }),
      changed: (retry) => {
        const sizes = new ResizeObserver(retry);
        const observed = new Set<Element>();
        const observe = () => {
          for (const child of observed)
            if (child.parentElement !== element) {
              sizes.unobserve(child);
              observed.delete(child);
            }
          for (const child of element.children)
            if (!observed.has(child)) {
              observed.add(child);
              sizes.observe(child);
            }
        };
        sizes.observe(element);
        observe();
        const children = new MutationObserver(() => {
          observe();
          retry();
        });
        children.observe(shell, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["data-navigation-loading", "data-navigation-height-confirmed"],
        });
        return () => {
          sizes.disconnect();
          children.disconnect();
        };
      },
      interrupted: (cancel) => {
        const keys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
        const key = (event: KeyboardEvent) => {
          if (keys.has(event.key)) cancel();
        };
        for (const name of ["wheel", "touchstart", "pointerdown"])
          element.addEventListener(name, cancel, { passive: true });
        element.ownerDocument.addEventListener("keydown", key);
        return () => {
          for (const name of ["wheel", "touchstart", "pointerdown"])
            element.removeEventListener(name, cancel);
          element.ownerDocument.removeEventListener("keydown", key);
        };
      },
      expire: (cancel) => {
        const timer = setTimeout(cancel, 5000);
        return () => clearTimeout(timer);
      },
    },
    top,
    finish,
  );
}

/** A primary nested catalogue replaces the shell viewport; auxiliary panels keep their own state. */
export function navigationViewport(root: HTMLElement | null): HTMLElement | null {
  return root?.querySelector<HTMLElement>("[data-navigation-scroll]") ?? root;
}
