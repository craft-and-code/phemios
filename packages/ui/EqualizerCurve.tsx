import { EqualizerBackdrop, type EqualizerAudio } from "./EqualizerBackdrop";
import { EqualizerPoints } from "./EqualizerPoints";
import { plotPosition } from "./equalizer-geometry";
import { For, Show } from "solid-js";
import type { EqView } from "./equalizer-editor";
/** Only plot coordinates live here; every gain value comes from the actual Rust coefficients. */
export function EqualizerCurve(props: {
  view: EqView;
  audio?: EqualizerAudio | undefined;
  channel: number;
  label: (key: string) => string;
  controls?:
    | {
        disabled: boolean;
        begin: () => number | null;
        point: (id: number, request: Record<string, unknown>) => void;
        end: (id: number, cancel: boolean) => void;
        key: (request: Record<string, unknown>) => void;
      }
    | undefined;
}) {
  const points = (values: number[]) =>
    values
      .map(
        (db, i) =>
          `${plotPosition(i / (values.length - 1), 0).x},${plotPosition(0, (24 - Math.max(-24, Math.min(24, db))) / 48).y}`,
      )
      .join(" ");
  return (
    <figure class="equalizer-curve">
      <div class="equalizer-plot">
        <EqualizerBackdrop audio={props.audio} />
        <svg
          viewBox="0 0 800 220"
          role={props.controls ? "group" : "img"}
          aria-label={props.label("Frequency response")}
        >
          <title>{props.label("Frequency response")}</title>
          <For
            each={[50, 200, 1000, 5000, 10000].filter(
              (hz) => hz < (props.view.response.frequencies_hz.at(-1) ?? 0) * 0.8,
            )}
          >
            {(hz) => {
              const x = () =>
                plotPosition(
                  Math.log(hz / (props.view.response.frequencies_hz[0] ?? 10)) /
                    Math.log(
                      (props.view.response.frequencies_hz.at(-1) ?? 24000) /
                        (props.view.response.frequencies_hz[0] ?? 10),
                    ),
                  0,
                ).x;
              return (
                <>
                  <line x1={x()} x2={x()} y1="30" y2="190" class="equalizer-grid" />
                  <text x={x()} y="214" text-anchor="middle">
                    {hz >= 1000 ? `${hz / 1000}k` : hz}
                  </text>
                </>
              );
            }}
          </For>
          <For each={[30, 50, 70, 90, 110, 130, 150, 170, 190]}>
            {(y) => <line x1="30" y1={y} x2="770" y2={y} class="equalizer-grid" />}
          </For>
          <text x="0" y="34">
            +24
          </text>
          <text x="12" y="114">
            0
          </text>
          <text x="0" y="194">
            −24
          </text>
          <text x="30" y="214">
            10 Hz
          </text>
          <text x="770" y="214" text-anchor="end">
            {Math.round(
              props.view.response.frequencies_hz[props.view.response.frequencies_hz.length - 1] ??
                0,
            )}{" "}
            Hz
          </text>
          <For each={props.view.response.channels[props.channel]!.bands_db}>
            {(values) => <polyline points={points(values)} class="equalizer-band-curve" />}
          </For>
          <polyline
            points={points(props.view.response.channels[0]!.sum_db)}
            class="equalizer-left-curve"
          />
          <polyline
            points={points(props.view.response.channels[1]!.sum_db)}
            class="equalizer-right-curve"
          />
          <polyline
            class="equalizer-control-line"
            aria-label={props.label("Control points")}
            points={[...(props.view.handles?.[props.channel] ?? [])]
              .sort((a, b) => a.x - b.x)
              .map((h) => {
                const p = plotPosition(h.x, h.y);
                return `${p.x},${p.y}`;
              })
              .join(" ")}
          />
          <Show when={props.controls}>
            {(controls) => (
              <EqualizerPoints
                view={props.view}
                channel={props.channel}
                label={props.label}
                {...controls()}
              />
            )}
          </Show>
        </svg>
      </div>
      <figcaption>
        {props.label("Theoretical response at")} {props.view.response.sample_rate} Hz ·{" "}
        {props.label("Left / right, display ±24 dB")} · {props.label("Dotted line: control points")}
      </figcaption>
    </figure>
  );
}
