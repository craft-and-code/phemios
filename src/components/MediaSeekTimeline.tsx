import { createSignal } from "solid-js";
import { t } from "../i18n";

const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

/** Retain the native seek cursor across clock updates until its transport acknowledges the commit. */
export function MediaSeekTimeline(props: {
  media: object | string | undefined;
  label?: string;
  position: number;
  duration: number;
  step: number | "any";
  disabled: boolean;
  /** Return the command promise after publishing its resulting position, including on refusal. */
  onSeek: (seconds: number) => unknown;
}) {
  const [draft, setDraft] = createSignal<{
    media: typeof props.media;
    value: number;
    committed?: true;
  }>();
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
          const held = draft();
          if (!held || held.media === props.media || held.committed) preview(event.currentTarget);
        }}
        onChange={async (event) => {
          const held = draft();
          if (props.disabled || (held && held.media !== props.media)) {
            setDraft(undefined);
            return;
          }
          const committed = {
            media: props.media,
            value: held?.value ?? event.currentTarget.valueAsNumber,
            committed: true as const,
          };
          setDraft(committed);
          try {
            await props.onSeek(committed.value);
          } finally {
            if (draft() === committed) setDraft(undefined);
          }
        }}
        onPointerUp={() => {
          // A release at the starting value can finish without a native change event.
          const held = draft();
          if (held && !held.committed)
            requestAnimationFrame(() => {
              if (draft() === held) setDraft(undefined);
            });
        }}
        onPointerCancel={() => {
          if (!draft()?.committed) setDraft(undefined);
        }}
        onBlur={() => {
          if (!draft()?.committed) setDraft(undefined);
        }}
      />
      <small>{props.duration ? clock(props.duration) : "—"}</small>
    </div>
  );
}
