import { IconButton } from "../../packages/ui/IconButton";
import { Icon } from "./Icon";
import { ResultCount } from "./ResultCount";
import { RangeRailBounds } from "./RangeRailBounds";
import { t } from "../i18n";
import { For, Show, createMemo, createSignal, createUniqueId } from "solid-js";
import { shiftInterval } from "../library/filtering";
import type { Interval } from "../library/types";
import type { CountBin } from "../library/distribution";
import { createRangeRailDrag } from "./range-rail-drag";

interface Props {
  label: string;
  domain: Interval;
  value: Interval;
  ticks: readonly number[];
  format: (value: number) => string;
  onChange: (value: Interval) => void;
  bins: readonly CountBin[] | undefined;
  countLabel: string;
  resultCount?: number | undefined;
}

/** Native keyboard bounds, movable selection and inclusive pointer/touch histogram painting. */
export function RangeRail(props: Props) {
  let track: HTMLDivElement | undefined;
  const hintId = createUniqueId();
  const [hover, setHover] = createSignal<number>();
  const [keyEdge, setKeyEdge] = createSignal<0 | 1 | "both">();
  const drag = createRangeRailDrag({
    track: () => track,
    value: () => props.value,
    domain: () => props.domain,
    change: (value) => props.onChange(value),
  });
  const span = () => props.domain[1] - props.domain[0];
  const position = (value: number) =>
    span() === 0 ? 0 : ((value - props.domain[0]) / span()) * 100;
  const label = createMemo(() =>
    props.value[0] === props.value[1]
      ? props.format(props.value[0])
      : `${props.format(props.value[0])} — ${props.format(props.value[1])}`,
  );
  const bins = createMemo<readonly CountBin[] | undefined>(
    (previous) => (drag.dragging() ? previous : props.bins),
    props.bins,
  );
  const counts = createMemo(() => new Map(bins()?.map((bin) => [bin.value, bin.count])));
  const maximum = createMemo(() => Math.max(1, ...(bins()?.map((bin) => bin.count) ?? [])));
  // Primitive keys retain focus/capture when result counts change during a gesture.
  const values = createMemo(() =>
    Array.from({ length: span() + 1 }, (_, index) => props.domain[0] + index),
  );
  const active = () => drag.active() ?? keyEdge();
  const hintValue = () => (drag.painting() ? props.value[drag.active() === 0 ? 0 : 1] : hover());
  const hintShown = () => keyEdge() === undefined && (!drag.dragging() || drag.painting());
  const hint = () => {
    const value = hintValue();
    return value === undefined || value < props.domain[0] || value > props.domain[1]
      ? undefined
      : bins()
        ? `${props.format(value)} · ${counts().get(value) ?? 0} ${props.countLabel}`
        : props.format(value);
  };
  const edgeClasses = (value: number) => ({
    "rail-edge-start": value === props.domain[0],
    "rail-edge-end": value === props.domain[1],
  });
  function keyboard(event: KeyboardEvent) {
    const deltas: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      Home: -span(),
      End: span(),
    };
    const delta = deltas[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    setKeyEdge("both");
    props.onChange(shiftInterval(props.value, delta, props.domain));
  }
  const keyDone = () => setKeyEdge(undefined);
  const keyboardSelect = (event: MouseEvent, value: number) => {
    // Pointer selection already ran on press and may now cover several bins.
    if (event.detail === 0) props.onChange([value, value]);
  };

  return (
    <section class="range-rail" aria-label={props.label}>
      <div class="rail-heading">
        <span>{props.label}</span>
        <output>{label()}</output>
        <Show when={props.resultCount !== undefined}>
          <ResultCount value={props.resultCount!} />
        </Show>
        <IconButton
          class="icon-button quiet rail-reset"
          label={t("Réinitialiser {0}", props.label)}
          title={t("Réinitialiser {0}", props.label)}
          disabled={props.value[0] === props.domain[0] && props.value[1] === props.domain[1]}
          onClick={() => {
            drag.cancel();
            setKeyEdge(undefined);
            setHover(undefined);
            props.onChange([props.domain[0], props.domain[1]]);
          }}
          icon={<Icon name="refresh" />}
        />
      </div>
      <div
        class="rail-track"
        classList={{ "rail-dragging": drag.dragging() }}
        ref={(element) => {
          track = element;
        }}
      >
        <div
          class="rail-histogram"
          style={{ "--rail-bin-count": values().length }}
          aria-label={t("Répartition par {0}", props.label.toLowerCase())}
        >
          <For each={values()}>
            {(value) => (
              <button
                class="histogram-bin"
                type="button"
                classList={{ selected: value >= props.value[0] && value <= props.value[1] }}
                aria-pressed={value >= props.value[0] && value <= props.value[1]}
                aria-label={
                  bins()
                    ? `${props.format(value)} : ${counts().get(value) ?? 0} ${props.countLabel}`
                    : props.format(value)
                }
                aria-describedby={hintValue() === value && hintShown() ? hintId : undefined}
                onPointerEnter={() => setHover(value)}
                onPointerLeave={() => setHover(undefined)}
                onFocus={() => setHover(value)}
                onBlur={() => setHover(undefined)}
                onPointerDown={(event) => drag.select(event, value)}
                onClick={(event) => keyboardSelect(event, value)}
              >
                <span
                  style={{
                    height: `${counts().get(value) ? 4 + ((counts().get(value) ?? 0) / maximum()) * 26 : 2}px`,
                  }}
                />
              </button>
            )}
          </For>
        </div>
        <Show when={hint() && hintShown()}>
          <div
            id={hintId}
            role="tooltip"
            class="rail-hint"
            style={{
              left: `${position(hintValue()!)}%`,
              transform: `translateX(-${position(hintValue()!)}%)`,
            }}
          >
            {hint()}
          </div>
        </Show>
        <div class="rail-line" />
        <button
          class="rail-band"
          type="button"
          aria-label={t("Déplacer la sélection {0}", props.label)}
          style={{
            left: `${position(props.value[0])}%`,
            width: `${position(props.value[1]) - position(props.value[0])}%`,
          }}
          onPointerDown={drag.start}
          onKeyDown={keyboard}
          onKeyUp={keyDone}
          onBlur={keyDone}
        />
        <For each={[0, 1] as const}>
          {(edge) => (
            <input
              type="range"
              min={props.domain[0]}
              max={props.domain[1]}
              step="1"
              value={props.value[edge]}
              aria-label={t(edge === 0 ? "{0} : début" : "{0} : fin", props.label)}
              aria-valuetext={props.format(props.value[edge])}
              onPointerDown={(event) => drag.bound(event, edge)}
              onKeyDown={(event) => {
                if (
                  [
                    "ArrowLeft",
                    "ArrowRight",
                    "ArrowUp",
                    "ArrowDown",
                    "Home",
                    "End",
                    "PageUp",
                    "PageDown",
                  ].includes(event.key)
                )
                  setKeyEdge(edge);
              }}
              onKeyUp={keyDone}
              onBlur={keyDone}
              onInput={(event) =>
                props.onChange(
                  edge === 0
                    ? [Math.min(Number(event.currentTarget.value), props.value[1]), props.value[1]]
                    : [props.value[0], Math.max(Number(event.currentTarget.value), props.value[0])],
                )
              }
            />
          )}
        </For>
      </div>
      <div class="rail-ticks">
        <Show when={active() === undefined}>
          <For each={props.ticks}>
            {(tick) => (
              <button
                type="button"
                style={{ left: `${position(tick)}%` }}
                classList={edgeClasses(tick)}
                aria-label={t("{0} : sélectionner {1}", props.label, props.format(tick))}
                onPointerDown={(event) => drag.select(event, tick)}
                onClick={(event) => keyboardSelect(event, tick)}
              >
                {props.format(tick)}
              </button>
            )}
          </For>
        </Show>
        <RangeRailBounds
          active={active()}
          paired={drag.painting() || active() === "both"}
          domain={props.domain}
          value={props.value}
          format={props.format}
          position={position}
        />
      </div>
      <p class="rail-instruction">{t("Cliquez ou glissez sur les barres")}</p>
    </section>
  );
}
