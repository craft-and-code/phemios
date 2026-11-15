import { createSignal, For } from "solid-js";
import { t } from "../i18n";
import { nextStarSelection } from "../library/star-selection";
import { Icon } from "./Icon";
/** Hover previews a cumulative rating; only a click changes the value, retaining the filter floor. */
export function StarRating(props: {
  value: number | null;
  label: string;
  onChange: (value: number | null) => void;
  floor?: number;
  disabled?: boolean | undefined;
}) {
  const [preview, setPreview] = createSignal<number | null>(null);
  return (
    <div
      class="stars"
      role="group"
      aria-label={props.label}
      onPointerLeave={() => setPreview(null)}
      onPointerCancel={() => setPreview(null)}
    >
      <For each={[1, 2, 3, 4, 5]}>
        {(value) => (
          <button
            type="button"
            aria-label={t("{0} étoile(s)", value)}
            aria-pressed={props.value === value}
            disabled={props.disabled}
            classList={{
              selected: preview() === null && value <= (props.value ?? 0),
              previewed: preview() !== null && value <= preview()!,
            }}
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") setPreview(value);
            }}
            onClick={() => {
              setPreview(null);
              props.onChange(nextStarSelection(props.value, value, props.floor));
            }}
          >
            <Icon name="star" />
          </button>
        )}
      </For>
    </div>
  );
}
