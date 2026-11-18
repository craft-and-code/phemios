type Watch = (visible: boolean) => void;
type Viewport = { observer: IntersectionObserver; watches: Map<Element, Watch> };
const nearbyViewports = new Map<Element | null, Viewport>();
const visibleViewports = new Map<Element | null, Viewport>();

/** Share one near-viewport observer per scrolling area across catalogue covers. */
export function observeArtwork(element: Element, publish: Watch, nearby = true) {
  if (typeof IntersectionObserver !== "function") {
    publish(true);
    return () => {};
  }
  const viewports = nearby ? nearbyViewports : visibleViewports;
  const root = element.closest("[data-navigation-scroll], main");
  let viewport = viewports.get(root);
  if (!viewport) {
    const watches = new Map<Element, Watch>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) watches.get(entry.target)?.(entry.isIntersecting);
      },
      { root, rootMargin: nearby ? "420px 0px" : "0px" },
    );
    viewport = { observer, watches };
    viewports.set(root, viewport);
  }
  const { observer, watches } = viewport;
  watches.set(element, publish);
  observer.observe(element);
  return () => {
    watches.delete(element);
    observer.unobserve(element);
    if (!watches.size) {
      observer.disconnect();
      viewports.delete(root);
    }
  };
}
