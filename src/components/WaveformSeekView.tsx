import { Show } from "solid-js";
import { t } from "../i18n";
import type { PlaybackState } from "../library/playback-state";
import { createWaveformPointer } from "../library/waveform-pointer";
import { createWaveformHover } from "../library/waveform-hover";
import { waveformPosition } from "../library/waveform";
import { waveformReference } from "../library/waveform-presentation";
/** Render a prepared timeline without acquiring audio or starting playback. Restored cursors can be positioned without acquiring audio. */
export function WaveformSeekView(props: {
  state: PlaybackState;
  path: string;
  /** Whether the envelope covers the whole track; otherwise a plain line marks the timeline. */
  complete: boolean;
  duration: number;
  position: number;
  busy: boolean;
  loading: boolean;
  error: string;
  title: string | undefined;
  onPreview: (position: number) => void;
  onSeek: (position: number) => void;
  onClearPreview: () => void;
}) {
  function position(event: PointerEvent & { currentTarget: HTMLInputElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    return waveformPosition(event.clientX, rect.left, rect.width, props.duration);
  }
  const disabled = () =>
    !["playing", "paused", "idle"].includes(props.state.status) ||
    !waveformReference(props.state) ||
    props.busy ||
    !props.duration;
  const hover = createWaveformHover(() => props.state.reference ?? "", disabled);
  function hoverPosition(event: PointerEvent & { currentTarget: HTMLInputElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientY < rect.top || event.clientY > rect.bottom) hover.clear();
    else hover.move(event.clientX, rect.left, rect.width, props.duration);
  }
  const gesture = createWaveformPointer({
    state: () => props.state,
    disabled,
    position,
    hover: hoverPosition,
    preview: (value) => props.onPreview(value),
    seek: (value) => props.onSeek(value),
    clear: () => {
      hover.clear();
      props.onClearPreview();
    },
  });
  const cursorVisible = () => props.duration > 0 && !!waveformReference(props.state);
  const lineVisible = () => cursorVisible() && !props.complete;
  const progress = () => Math.max(0, Math.min(100, (props.position / (props.duration || 1)) * 100));
  return (
    <div
      class="waveform-seek"
      classList={{
        "waveform-idle": props.state.status === "idle",
        "waveform-playing": props.state.status === "playing",
      }}
      aria-busy={props.loading}
      title={props.title}
    >
      <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
        <line
          x1="0"
          x2="1000"
          y1="20"
          y2="20"
          class="waveform-baseline"
          classList={{ "waveform-line": lineVisible() }}
          vector-effect="non-scaling-stroke"
        />
        <path class="waveform-envelope" d={props.path} />
        <line
          class="waveform-cursor"
          visibility={cursorVisible() ? "visible" : "hidden"}
          x1={progress() * 10}
          x2={progress() * 10}
          y1="2"
          y2="38"
        />
      </svg>
      <svg
        class="waveform-played-layer"
        viewBox="0 0 1000 40"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{ "clip-path": `inset(0 ${100 - progress()}% 0 0)` }}
      >
        <line
          x1="0"
          x2="1000"
          y1="20"
          y2="20"
          class="waveform-played waveform-played-line"
          visibility={lineVisible() ? "visible" : "hidden"}
          vector-effect="non-scaling-stroke"
        />
        <path class="waveform-played" d={props.path} />
      </svg>
      <svg
        class="waveform-hover-layer"
        viewBox="0 0 1000 40"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line
          class="waveform-hover-cursor"
          visibility={hover.position() === undefined ? "hidden" : "visible"}
          x1={((hover.position() ?? 0) / (props.duration || 1)) * 1000}
          x2={((hover.position() ?? 0) / (props.duration || 1)) * 1000}
          y1="0"
          y2="40"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <input
        type="range"
        min="0"
        max={props.duration || 1}
        step="1"
        value={props.position}
        disabled={disabled()}
        aria-label={t("Position de lecture")}
        onInput={(event) => props.onPreview(Number(event.currentTarget.value))}
        onChange={(event) => props.onSeek(Number(event.currentTarget.value))}
        onPointerDown={gesture.down}
        onPointerMove={gesture.move}
        onPointerUp={gesture.up}
        onPointerLeave={hover.clear}
        onPointerCancel={gesture.cancel}
        onLostPointerCapture={gesture.cancel}
        onBlur={gesture.cancel}
      />
      <Show when={props.error}>
        <span class="waveform-warning" role="status">
          {t("Forme d’onde indisponible")}
        </span>
      </Show>
    </div>
  );
}
