import { onMount, onCleanup, createEffect, on } from "solid-js";
import { t } from "../i18n";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { Icon } from "./Icon";
import "./AlbumTrackCheckbox.css";
/** Checked means included. A failed save retains the last confirmed state. */
export function AlbumTrackCheckbox(props: {
  hidden: boolean;
  disabled?: boolean;
  title?: string | undefined;
  onToggle: () => void;
}) {
  function fitTarget(element: HTMLLabelElement) {
    onMount(() => {
      const content = element.parentElement?.querySelector<HTMLElement>(".track-heading-content");
      if (!content) return;
      const heading = element.parentElement!;
      let width = 0,
        size = 0,
        frame = 0;
      const fit = () => {
        const nextWidth = heading.getBoundingClientRect().width;
        const height = content.getBoundingClientRect().height;
        // Reserve the largest required height at this width: shrinking the square
        // can wrap the title again and otherwise cause a resize feedback loop.
        const next = nextWidth !== width ? height : Math.max(size, height);
        width = nextWidth;
        if (next !== size) {
          size = next;
          element.style.setProperty("--album-track-hit-size", `${size}px`);
        }
      };
      const schedule = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(fit);
      };
      fit();
      createEffect(
        on(
          () => props.title,
          () => {
            width = 0;
            schedule();
          },
          { defer: true },
        ),
      );
      const observer = new ResizeObserver(schedule);
      observer.observe(content);
      observer.observe(heading);
      onCleanup(() => {
        cancelAnimationFrame(frame);
        observer.disconnect();
      });
    });
  }
  const label = () =>
    props.title
      ? t("Inclure {0} dans la lecture de l’album", props.title)
      : t("Inclure cette piste dans la lecture de l’album");
  const tooltip = () =>
    props.hidden
      ? props.title
        ? t("Inclure {0} dans la lecture de l’album", props.title)
        : t("Inclure cette piste dans la lecture de l’album")
      : props.title
        ? t("Exclure {0} de la lecture de l’album", props.title)
        : t("Exclure cette piste de la lecture de l’album");
  return (
    <CheckboxRow
      checked={!props.hidden}
      disabled={props.disabled}
      aria-label={label()}
      title={tooltip()}
      labelProps={{ class: "album-track-include", ref: fitTarget, title: tooltip() }}
      onChange={(event) => {
        event.currentTarget.checked = !props.hidden;
        props.onToggle();
      }}
    >
      <span class="album-track-checkbox-mark" aria-hidden="true">
        <Icon name="check" />
      </span>
      <span class="sr-only">{label()}</span>
    </CheckboxRow>
  );
}
