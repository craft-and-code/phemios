import { createSignal } from "solid-js";
import { t } from "../i18n";

const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

/** Keep a native seek gesture independent of timeupdate until the user commits it. */
export function MediaSeekTimeline(props: {
  media: object | string | undefined;
  label?: string;
  position: number;
  duration: number;
  step: number | "any";
  disabled: boolean;
  onSeek: (seconds: number) => void;
}) {
  const [draft, setDraft] = createSignal<{ media: typeof props.media; value: number }>();
  const position = () => {
    const held = draft();
    return held && held.media === props.media ? held.value : props.position;
  };
  const preview = (input: HTMLInputElement) =>
    setDraft({ media: props.media, value: input.valueAsNumber });
  return (
    <div class="playback-progress">
      <small>{clock(position())}</small>
      <input
        type="range"
        min="0"
        max={props.duration || 1}
        step={props.step}
        value={position()}
        disabled={props.disabled || !props.duration}
        aria-label={props.label ?? t("Position de lecture")}
        aria-valuetext={clock(position())}
        onPointerDown={(event) => preview(event.currentTarget)}
        onInput={(event) => {
          if (!draft() || draft()?.media === props.media) preview(event.currentTarget);
        }}
        onChange={(event) => {
          const held = draft();
          if (!props.disabled && (!held || held.media === props.media))
            props.onSeek(held?.value ?? event.currentTarget.valueAsNumber);
          setDraft(undefined);
        }}
        onPointerUp={() => {
          // A release at the starting value can finish without a native change event.
          const held = draft();
          if (held)
            requestAnimationFrame(() => {
              if (draft() === held) setDraft(undefined);
            });
        }}
        onPointerCancel={() => setDraft(undefined)}
        onBlur={() => setDraft(undefined)}
      />
      <small>{props.duration ? clock(props.duration) : "—"}</small>
    </div>
  );
}
