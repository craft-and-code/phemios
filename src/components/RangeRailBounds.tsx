import { For, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import type { Interval } from "../library/types";
import { rangeLabelEdges, type ActiveRailBound, type LabelGeometry } from "./range-rail-labels";

/** Measure real labels, including edge alignment, fonts and resizing; hidden labels retain geometry. */
export function RangeRailBounds(props: {
  active: ActiveRailBound;
  paired: boolean;
  domain: Interval;
  value: Interval;
  format: (value: number) => string;
  position: (value: number) => number;
}) {
  let container: HTMLDivElement | undefined;
  const labels: (HTMLSpanElement | undefined)[] = [];
  const [geometry, setGeometry] = createSignal<LabelGeometry>();
  const visible = createMemo(() =>
    rangeLabelEdges(props.active, props.paired, props.value[0] === props.value[1], geometry()),
  );
  const measure = () => {
    const lower = labels[0]?.getBoundingClientRect();
    const upper = labels[1]?.getBoundingClientRect();
    setGeometry(
      lower && upper
        ? [
            [lower.left, lower.right],
            [upper.left, upper.right],
          ]
        : undefined,
    );
  };
  createEffect(() => {
    // Position/text changes can move labels without changing their observed size.
    for (const value of props.value) {
      void props.format(value);
      void props.position(value);
    }
    void props.domain[0];
    void props.domain[1];
    measure();
  });
  onMount(() => {
    const observer = new ResizeObserver(measure);
    if (container) observer.observe(container);
    for (const label of labels) if (label) observer.observe(label);
    measure();
    onCleanup(() => observer.disconnect());
  });
  return (
    <div
      class="rail-bound-labels"
      ref={(element) => {
        container = element;
      }}
      aria-hidden="true"
    >
      <For each={[0, 1] as const}>
        {(edge) => (
          <span
            class="rail-active-tick"
            data-edge={edge}
            data-visible={visible().includes(edge)}
            ref={(element) => {
              labels[edge] = element;
            }}
            classList={{
              "rail-edge-start": props.value[edge] === props.domain[0],
              "rail-edge-end": props.value[edge] === props.domain[1],
            }}
            style={{
              left: `${props.position(props.value[edge])}%`,
              visibility: visible().includes(edge) ? "visible" : "hidden",
            }}
          >
            {props.format(props.value[edge])}
          </span>
        )}
      </For>
    </div>
  );
}
