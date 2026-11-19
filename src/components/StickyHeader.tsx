import { onMount, onCleanup, Show, type ParentProps } from "solid-js";
/** Shared headers may explicitly reserve no space; shell measurements follow their actual visibility. */
export function StickyHeader(
  props: ParentProps<{
    shell?: boolean;
    measurePageHeader?: boolean;
    class?: string;
    separator?: boolean;
    visible?: boolean | undefined;
  }>,
) {
  let header!: HTMLElement;
  onMount(() => {
    if (!props.shell && !props.measurePageHeader) return;
    const main = props.shell ? header.closest("main") : null;
    const target = props.shell ? main : header.parentElement;
    if (!target) return;
    const property = props.shell ? "--catalog-header-height" : "--page-header-height";
    const measure = () => {
      target.style.setProperty(property, `${header.getBoundingClientRect().height}px`);
      if (main)
        main.style.setProperty("--content-height", `${main.getBoundingClientRect().height}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    if (main) observer.observe(main);
    measure();
    onCleanup(() => {
      observer.disconnect();
      target.style.removeProperty(property);
      main?.style.removeProperty("--content-height");
    });
  });
  return (
    <header
      hidden={props.visible === false}
      ref={(element) => {
        header = element;
      }}
      data-separator={props.separator === false ? "hidden" : undefined}
      class={`sticky-header ${props.shell ? "catalog-header" : "page-sticky-header"} ${props.class ?? ""}`}
    >
      <Show when={props.visible !== false}>{props.children}</Show>
    </header>
  );
}
