import { For, Match, Show, Switch, createUniqueId } from "solid-js";
import { Dynamic } from "solid-js/web";
import { resolveIcon } from "./icon-symbols";
import ShieldCheck from "lucide-solid/icons/shield-check";

import type { DoctorReport } from "../navigation/routes";

export type DoctorTopic = DoctorReport;
const symbols: Record<Exclude<DoctorTopic, "artwork" | "application" | "integrity">, string> = {
  health: "doctor",
  credits: "users",
  duplicates: "copy",
  reattachments: "graph",
  playback: "volume",
  dsp: "settings",
};

/** Decorative diagrams illustrate a report, never a live measurement or a repair. */
export function DoctorCardArt(props: { topic: DoctorTopic }) {
  const scanClip = `doctor-scan-${createUniqueId()}`;
  const symbol = () => {
    const topic = props.topic;
    return topic === "integrity" || topic === "artwork" || topic === "application"
      ? undefined
      : symbols[topic];
  };
  return (
    <div class={`doctor-card-art doctor-art-${props.topic}`} aria-hidden="true">
      <svg viewBox="0 0 280 220" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle class="doctor-art-orbit" cx="140" cy="110" r="85" stroke-dasharray="3 12" />
        <circle class="doctor-art-halo" cx="140" cy="110" r="60" />
        <Switch>
          <Match when={props.topic === "health"}>
            <path
              class="doctor-art-trace"
              d="M18 156h42l12-22 16 42 17-31h14m42 0h19l13-24 15 38 14-13h40"
            />
            <g class="doctor-art-float">
              <rect x="38" y="40" width="28" height="28" rx="7" />
              <path d="M46 54h12m-6-6v12" stroke-linecap="round" />
            </g>
          </Match>
          <Match when={props.topic === "credits"}>
            <For each={["M92 78 80 65", "M188 78 204 65", "M94 143 80 151", "M186 143 196 151"]}>
              {(path) => <path class="doctor-credit-connector" d={path} />}
            </For>
            <For
              each={[
                [45, 34],
                [211, 34],
                [49, 166],
                [203, 166],
              ]}
            >
              {([x, y]) => (
                <g class="doctor-art-float">
                  <rect x={x} y={y} width="28" height="28" rx="8" />
                  <circle cx={x! + 14} cy={y! + 10} r="3" />
                  <path d={`M${x! + 7} ${y! + 22}q7-10 14 0`} />
                </g>
              )}
            </For>
          </Match>
          <Match when={props.topic === "integrity"}>
            <path d="M43 68V49h23m171 19V49h-23M43 151v20h23m171-20v20h-23" />
            <defs>
              <clipPath id={scanClip} clipPathUnits="userSpaceOnUse">
                <rect class="doctor-art-reveal" x="0" y="-110" width="280" height="220" />
              </clipPath>
            </defs>
            <g class="doctor-art-shield doctor-art-shield-dim" transform="translate(114 84)">
              <ShieldCheck size={52} strokeWidth={1.3} />
            </g>
            <g clip-path={`url(#${scanClip})`}>
              <g class="doctor-art-shield" transform="translate(114 84)">
                <ShieldCheck size={52} strokeWidth={1.3} />
              </g>
            </g>
            <path class="doctor-art-scan" d="M62 110h156" />
            <path d="M86 183h13m7 0h27m7 0h12m7 0h32" stroke-width="3" />
          </Match>
          <Match when={props.topic === "duplicates"}>
            <g class="doctor-art-float">
              <rect x="37" y="54" width="40" height="52" rx="6" />
              <path d="M46 69h22m-22 9h15m-15 9h22" />
            </g>
            <g class="doctor-art-float">
              <rect x="203" y="114" width="40" height="52" rx="6" />
              <path d="M212 129h22m-22 9h15m-15 9h22" />
            </g>
            <path
              class="doctor-art-trace"
              d="M77 80h16m94 60h16M73 156h26m83-92h26"
              stroke-dasharray="4 5"
            />
          </Match>
          <Match when={props.topic === "reattachments"}>
            <path
              class="doctor-art-trace"
              d="M40 58h28l29 31m86 42 29 31h28M40 162h28l29-31m86-42 29-31h28"
              stroke-dasharray="4 6"
            />
            <For
              each={[
                [40, 58],
                [240, 58],
                [40, 162],
                [240, 162],
              ]}
            >
              {([x, y]) => <circle class="doctor-art-pulse" cx={x} cy={y} r="8" />}
            </For>
          </Match>
          <Match when={props.topic === "playback" || props.topic === "dsp"}>
            <For each={[0, 1, 2, 3, 4, 5, 6]}>
              {(i) => (
                <path
                  class="doctor-art-meter"
                  d={`M${95 + i * 15} 176v-${12 + [8, 20, 28, 36, 24, 14, 8][i]!}`}
                  style={{ "animation-delay": `${i * -0.18}s` }}
                  stroke-width="5"
                  stroke-linecap="round"
                />
              )}
            </For>
            <path d="M48 72h28m128 0h28" />
            <circle class="doctor-art-pulse" cx="40" cy="72" r="7" />
            <circle class="doctor-art-pulse" cx="240" cy="72" r="7" />
          </Match>
          <Match when={props.topic === "artwork"}>
            <g class="doctor-art-scene" stroke-linecap="round" stroke-linejoin="round">
              <g class="doctor-art-gallery-left">
                <rect class="doctor-art-frame" x="38" y="64" width="96" height="110" rx="8" />
                <circle cx="78" cy="100" r="12" />
                <path d="M54 149c3-22 45-22 48 0" />
              </g>
              <g class="doctor-art-gallery-right">
                <rect class="doctor-art-frame" x="151" y="54" width="91" height="110" rx="8" />
                <path d="m216 75 6 11 12 2-8 9 2 12-12-6-11 6 2-12-9-9 12-2z" />
              </g>
              <g class="doctor-art-gallery-front">
                <rect class="doctor-art-frame" x="75" y="74" width="130" height="100" rx="8" />
                <circle cx="171" cy="106" r="9" />
                <path d="m76 150 36-33a6 6 0 0 1 8 0l25 24 11-10a6 6 0 0 1 8 0l40 32" />
              </g>
            </g>
          </Match>
          <Match when={props.topic === "application"}>
            <g class="doctor-art-scene" stroke-linecap="round" stroke-linejoin="round">
              <rect class="doctor-art-frame" x="42" y="49" width="196" height="108" rx="10" />
              <path d="M42 76h196m-151-13h45" opacity="0.45" />
              <circle cx="56" cy="63" r="2" fill="currentColor" stroke="none" />
              <circle cx="65" cy="63" r="2" fill="currentColor" stroke="none" opacity="0.55" />
              <circle cx="74" cy="63" r="2" fill="currentColor" stroke="none" opacity="0.35" />
              <g class="doctor-art-log" stroke-width="2">
                <path d="m59 92 5 5-5 5m10 0h6m13-5h39m8 0h28" />
              </g>
              <g class="doctor-art-log" stroke-width="2">
                <path d="M59 119h9m20 0h24m8 0h42m8 0h24" />
              </g>
              <g class="doctor-art-log" stroke-width="2">
                <path d="M59 140h9m20 0h44m8 0h19" />
              </g>
              <circle cx="211" cy="120" r="13" opacity="0.55" />
              <path class="doctor-art-status-mark" d="m205 120 4 4 7-8" stroke-width="2" />
              <path d="M96 177h88m-44 0v-20" opacity="0.45" />
              <circle cx="96" cy="177" r="3" class="doctor-art-frame" />
              <circle cx="184" cy="177" r="3" class="doctor-art-frame" />
            </g>
          </Match>
        </Switch>
        <Show when={symbol()}>
          {(name) => (
            <g class="doctor-art-symbol" transform="translate(114 84)">
              <Dynamic
                component={resolveIcon(name())}
                size={52}
                strokeWidth={1.3}
                aria-hidden="true"
              />
            </g>
          )}
        </Show>
      </svg>
    </div>
  );
}
