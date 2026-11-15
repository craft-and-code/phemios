import { createEffect, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import {
  alignedCatalogueRow,
  alphabetOrder,
  catalogueReadingEdge,
  scrollToAlbum,
} from "../library/alphabet";
import { navigationViewport } from "../navigation/scroll-position";
import { t } from "../i18n";
import "./AlphabetRail.css";
/** Pointer scrubbing selects an existing initial; the host owns catalogue order and scrolling. */
export function AlphabetRail(props: {
  available: readonly string[];
  reverse?: boolean;
  label?: string;
  content?: (() => HTMLElement | undefined) | undefined;
  rowSelector?: string;
  rowInitial?: (row: HTMLElement) => string | undefined;
  onSelect: (letter: string) => boolean | void;
  landing?: () => { reference: string; letter: string } | undefined;
  landingNode?: (reference: string) => HTMLElement | undefined;
}) {
  const letters = () => alphabetOrder(props.reverse);
  const [preview, setPreview] = createSignal("");
  const [current, setCurrent] = createSignal<string>();
  let scrollPane: HTMLElement | null;
  let jumpTop: number | undefined;
  const [bounds, setBounds] = createSignal<{
    left: number;
    top: number;
    height: number;
    width: number;
  }>();
  let root!: HTMLElement;
  onMount(() => {
    const content = props.content?.() ?? root.parentElement;
    const viewport =
      content?.closest<HTMLElement>("main,[data-alphabet-viewport]") ?? content?.parentElement;
    if (!content || !viewport) return;
    const header = viewport.querySelector<HTMLElement>(".catalog-header");
    const scroller = navigationViewport(viewport) ?? viewport;
    scrollPane = scroller;
    const selector = props.rowSelector ?? "[data-initial]";
    const initial = (row: HTMLElement) => props.rowInitial?.(row) ?? row.dataset.initial;
    let rows: NodeListOf<HTMLElement> | undefined;
    let frame: number | undefined;
    const measure = () => {
      frame = undefined;
      const view = viewport.getBoundingClientRect(),
        pane = content.getBoundingClientRect(),
        headerBottom = header?.getBoundingClientRect().bottom ?? 0;
      const scrollRect = scroller === viewport ? view : scroller.getBoundingClientRect();
      const top = Math.max(0, scrollRect.top + 4, headerBottom > 0 ? headerBottom + 8 : 0),
        bottom = Math.min(window.innerHeight, scrollRect.bottom) - 4;
      const height = bottom - top,
        gutter = pane.left - view.left;
      const next =
        height >= 27 * 14 && gutter >= 24
          ? {
              left: view.left + (gutter - Math.min(28, gutter - 4)) / 2,
              top,
              height,
              width: Math.min(28, gutter - 4),
            }
          : undefined;
      setBounds((previous) =>
        previous &&
        next &&
        previous.left === next.left &&
        previous.top === next.top &&
        previous.height === next.height &&
        previous.width === next.width
          ? previous
          : next,
      );
      if (!next) return;
      // At the end of a grid the viewport may clamp a jump to a later letter.
      if (jumpTop !== undefined && Math.abs(jumpTop - scroller.scrollTop) < 1) return;
      jumpTop = undefined;
      const aligned = alignedCatalogueRow(content, viewport, scroller, selector);
      if (aligned) {
        setCurrent(initial(aligned));
        return;
      }
      rows ??= content.querySelectorAll<HTMLElement>(selector);
      const edge = catalogueReadingEdge(viewport, scroller);
      const maximum = scroller.scrollHeight - scroller.clientHeight;
      const last = rows[rows.length - 1];
      // At the bottom the last row can stay below the reading edge.
      if (
        last &&
        maximum > 1 &&
        scroller.scrollTop >= maximum - 1 &&
        last.getBoundingClientRect().top < bottom
      ) {
        setCurrent(initial(last));
        return;
      }
      // Rows follow visual order. Use a binary search rather than measuring the whole catalogue.
      let first = 0;
      let end = rows.length;
      while (first < end) {
        const middle = Math.floor((first + end) / 2);
        if (rows[middle]!.getBoundingClientRect().bottom <= edge) first = middle + 1;
        else end = middle;
      }
      const row = rows[first];
      setCurrent(row && row.getBoundingClientRect().top < bottom ? initial(row) : undefined);
    };
    const schedule = () => {
      if (frame === undefined) frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(content);
    observer.observe(viewport);
    if (header) observer.observe(header);
    const mutations = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node instanceof Element && (node.matches(selector) || node.querySelector(selector)),
          ),
        )
      ) {
        rows = undefined;
        jumpTop = undefined;
        schedule();
      }
    });
    mutations.observe(content, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    // Track both the nested catalogue and ancestor scrolling (for the fixed rail's placement).
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    measure();
    onCleanup(() => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    });
  });
  const mark = (letter: string) => {
    jumpTop = scrollPane?.scrollTop;
    setCurrent(letter);
  };
  createEffect(() => {
    const landing = props.landing?.();
    if (!landing) return;
    const frame = requestAnimationFrame(() => {
      const node = props.landingNode?.(landing.reference);
      if (!node) return;
      scrollToAlbum(node);
      mark(landing.letter);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  let pointer: number | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let lastPointerLetter: string | undefined;
  const select = (letter: string) => {
    clearTimeout(timer);
    setPreview(letter);
    if (props.available.includes(letter) && props.onSelect(letter) !== false) mark(letter);
  };
  const selectPointer = (letter: string) => {
    if (lastPointerLetter === letter) return;
    lastPointerLetter = letter;
    select(letter);
  };
  const end = () => {
    clearTimeout(timer);
    pointer = undefined;
    lastPointerLetter = undefined;
    timer = setTimeout(() => setPreview(""), 500);
  };
  onCleanup(() => clearTimeout(timer));
  return (
    <nav
      ref={(element) => {
        root = element;
      }}
      class="alphabet-rail"
      style={
        bounds()
          ? {
              left: `${bounds()!.left}px`,
              top: `${bounds()!.top}px`,
              height: `${bounds()!.height}px`,
              width: `${bounds()!.width}px`,
            }
          : { display: "none" }
      }
      aria-label={props.label ?? t("Index alphabétique des albums")}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        pointer = event.pointerId;
        event.currentTarget.setPointerCapture(pointer);
      }}
      onPointerMove={(event) => {
        if (pointer !== event.pointerId) return;
        event.preventDefault();
        const bounds = event.currentTarget.getBoundingClientRect();
        const index = Math.max(
          0,
          Math.min(
            letters().length - 1,
            Math.floor(((event.clientY - bounds.top) / bounds.height) * letters().length),
          ),
        );
        selectPointer(letters()[index]!);
      }}
      onPointerUp={(event) => {
        if (pointer === event.pointerId) {
          if (event.currentTarget.hasPointerCapture(pointer))
            event.currentTarget.releasePointerCapture(pointer);
          end();
        }
      }}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <For each={letters()}>
        {(letter) => (
          <button
            type="button"
            aria-label={t("Aller à la lettre {0}", letter)}
            aria-disabled={!props.available.includes(letter)}
            aria-current={current() === letter ? "true" : undefined}
            classList={{ "is-current": current() === letter }}
            onPointerDown={(event) => {
              if (event.button === 0) selectPointer(letter);
            }}
            onClick={(event) => {
              if (event.detail === 0) {
                select(letter);
                end();
              }
            }}
            onFocus={() => setPreview(letter)}
            onBlur={() => setPreview("")}
          >
            {letter}
          </button>
        )}
      </For>
      <Show when={preview()}>
        <span
          class="alphabet-preview"
          aria-hidden="true"
          style={{
            top: `${Math.min(88, Math.max(0, (letters().indexOf(preview()) / letters().length) * 100))}%`,
          }}
        >
          {preview()}
        </span>
      </Show>
    </nav>
  );
}
