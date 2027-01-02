import { For, type ParentProps } from "solid-js";
import type { OpticalMode } from "../dvd/model";
import { StickyHeader } from "./StickyHeader";
import { t } from "../i18n";
const modes = [
  { id: "cd", label: "CD" },
  { id: "dvd", label: "DVD" },
  { id: "bluray", label: "Blu-ray" },
] as const;
/** The three disc views share one toolbar and one switch. */
export function OpticalHeader(
  props: ParentProps<{
    mode: OpticalMode;
    disabled?: boolean;
    onChange?: ((mode: OpticalMode) => unknown) | undefined;
  }>,
) {
  async function change(mode: OpticalMode, button: HTMLButtonElement) {
    if (props.disabled || !props.onChange || mode === props.mode) return;
    const page = button.closest(".cd-page"),
      focused = button.parentElement?.contains(document.activeElement);
    await props.onChange(mode);
    // CD and DVD render their own header, so the pressed button may have been replaced.
    if (focused && page?.isConnected)
      page
        .querySelector<HTMLButtonElement>('.optical-modes [aria-checked="true"]')
        ?.focus({ preventScroll: true });
  }
  return (
    <StickyHeader>
      <div class="page-heading cd-header-heading">
        <div class="optical-modes" role="radiogroup" aria-label={t("Type de disque")}>
          <For each={modes}>
            {(item, index) => (
              <button
                type="button"
                role="radio"
                aria-checked={props.mode === item.id}
                tabindex={props.mode === item.id ? 0 : -1}
                disabled={props.disabled || !props.onChange}
                onClick={(event) => void change(item.id, event.currentTarget)}
                onKeyDown={(event) => {
                  const step =
                    event.key === "ArrowRight" || event.key === "ArrowDown"
                      ? 1
                      : event.key === "ArrowLeft" || event.key === "ArrowUp"
                        ? -1
                        : 0;
                  const next = step && modes[(index() + step + modes.length) % modes.length];
                  if (!next) return;
                  event.preventDefault();
                  void change(next.id, event.currentTarget);
                }}
              >
                {item.label}
              </button>
            )}
          </For>
        </div>
        <div class="cd-header-actions">{props.children}</div>
      </div>
    </StickyHeader>
  );
}
