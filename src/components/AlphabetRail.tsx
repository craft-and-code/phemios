import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { alphabetOrder } from "../library/alphabet";
import { t } from "../i18n";
import "./AlphabetRail.css";
/** Pointer scrubbing selects an existing initial; the host owns catalogue order and scrolling. */
export function AlphabetRail(props: {
  available: readonly string[];
  reverse?: boolean;
  label?: string;
  content?: (() => HTMLElement | undefined) | undefined;
  onSelect: (letter: string) => void;
}) {
  const letters = () => alphabetOrder(props.reverse);
  const [preview, setPreview] = createSignal("");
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
    const measure = () => {
      const view = viewport.getBoundingClientRect(),
        pane = content.getBoundingClientRect(),
        headerBottom = header?.getBoundingClientRect().bottom ?? 0;
      const scrollPane = content.hasAttribute("data-navigation-scroll") ? pane : view;
      const top = Math.max(0, scrollPane.top + 4, headerBottom > 0 ? headerBottom + 8 : 0),
        bottom = Math.min(window.innerHeight, scrollPane.bottom) - 4;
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
    };
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(viewport);
    if (header) observer.observe(header);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    measure();
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    });
  });
  let pointer: number | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  const select = (letter: string) => {
    clearTimeout(timer);
    setPreview(letter);
    if (props.available.includes(letter)) props.onSelect(letter);
  };
  const end = () => {
    pointer = undefined;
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
        select(letters()[index]!);
      }}
      onPointerUp={(event) => {
        if (pointer === event.pointerId) {
          if (event.currentTarget.hasPointerCapture(pointer))
            event.currentTarget.releasePointerCapture(pointer);
          end();
        }
      }}
      onPointerCancel={end}
    >
      <For each={letters()}>
        {(letter) => (
          <button
            type="button"
            aria-label={t("Aller à la lettre {0}", letter)}
            aria-disabled={!props.available.includes(letter)}
            classList={{ "is-current": preview() === letter }}
            onPointerDown={() => select(letter)}
            onClick={() => {
              select(letter);
              end();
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
