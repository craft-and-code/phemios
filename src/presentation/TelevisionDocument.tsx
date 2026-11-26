import { onMount, onCleanup, type JSX } from "solid-js";
import { Portal, delegateEvents, clearDelegatedEvents, DelegatedEvents } from "solid-js/web";
/** A related window uses the existing styles and live Solid tree, with no account bootstrap. */
export function TelevisionDocument(props: {
  target: Window;
  title?: string;
  interactive?: boolean;
  onReady: () => void;
  children: JSX.Element;
}) {
  const target = props.target,
    doc = target.document;
  onMount(() => {
    if (props.interactive) delegateEvents([...DelegatedEvents], doc);
    doc.title = props.title ?? "Phémios · Lecture TV";
    const base = doc.createElement("base");
    base.href = location.href;
    doc.head.append(base);
    const styles = new Map<Element, { copy: Element; snapshot: string }>();
    const syncStyles = () => {
      const sources = [...document.head.querySelectorAll("style, link[rel~=stylesheet]")];
      for (const [source, held] of styles) {
        if (!sources.includes(source)) {
          held.copy.remove();
          styles.delete(source);
        }
      }
      let previous: Element = base;
      for (const source of sources) {
        let held = styles.get(source);
        const snapshot = source.outerHTML;
        if (!held || held.snapshot !== snapshot) {
          const copy = source.cloneNode(true) as HTMLLinkElement;
          if (source instanceof HTMLLinkElement) copy.href = source.href;
          if (held) held.copy.replaceWith(copy);
          held = { copy, snapshot };
          styles.set(source, held);
        }
        // Keep cascade order without reattaching unchanged links or touching the live player.
        if (previous.nextSibling !== held.copy)
          doc.head.insertBefore(held.copy, previous.nextSibling);
        previous = held.copy;
      }
    };
    syncStyles();
    const styleObserver = new MutationObserver(syncStyles);
    styleObserver.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    const appearance = () => {
      for (const name of ["class", "style", "lang", "data-theme"]) {
        const value = document.documentElement.getAttribute(name);
        if (value === null) doc.documentElement.removeAttribute(name);
        else doc.documentElement.setAttribute(name, value);
      }
    };
    appearance();
    const observer = new MutationObserver(appearance);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "lang", "data-theme"],
    });
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(props.onReady);
    });
    onCleanup(() => {
      if (props.interactive) clearDelegatedEvents(doc);
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      styleObserver.disconnect();
      base.remove();
      for (const { copy } of styles.values()) copy.remove();
      styles.clear();
    });
  });
  return <Portal mount={doc.body}>{props.children}</Portal>;
}
