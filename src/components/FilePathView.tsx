import { Show } from "solid-js";
import { t } from "../i18n";
import "./FilePathView.css";

/** A file path. When it can be shown in the system file browser it is a button whose text stays selectable. */
export function FilePathView(props: {
  path: string;
  busy?: boolean | undefined;
  onReveal?: (() => void) | undefined;
}) {
  let press: { x: number; y: number } | undefined;
  const reveal = () => {
    if (!props.busy) props.onReveal?.();
  };
  return (
    <Show when={props.onReveal} fallback={<code class="file-path">{props.path}</code>}>
      {/* A native button does not let its text be selected for copying. */}
      <code
        class="file-path file-path-action"
        role="button"
        tabindex="0"
        title={t("Montrer l’élément dans le Finder ou l’explorateur de fichiers du système")}
        aria-label={t("Afficher {0} dans l’explorateur", props.path)}
        aria-disabled={props.busy}
        onPointerDown={(event) => (press = { x: event.clientX, y: event.clientY })}
        onClick={(event) => {
          // Dragging across the path selects it; that must not open another window.
          const moved = press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4;
          press = undefined;
          if (!moved && event.detail < 2) reveal();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          if (!event.repeat) reveal();
        }}
      >
        {props.path}
      </code>
    </Show>
  );
}
