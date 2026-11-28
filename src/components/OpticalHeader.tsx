import type { ParentProps } from "solid-js";
import { StickyHeader } from "./StickyHeader";
import { t } from "../i18n";
/** Optical modes reuse the app's binary switch and one shared toolbar typography. */
export function OpticalHeader(
  props: ParentProps<{
    dvd: boolean;
    disabled?: boolean;
    onChange?: ((dvd: boolean) => unknown) | undefined;
  }>,
) {
  async function change(value: boolean, button: HTMLButtonElement) {
    if (props.disabled || !props.onChange || value === props.dvd) return;
    const page = button.closest(".cd-page"),
      focused = document.activeElement === button;
    await props.onChange(value);
    if (
      focused &&
      !button.isConnected &&
      page?.isConnected &&
      document.activeElement === document.body
    )
      page.querySelector<HTMLButtonElement>("[data-optical-mode]")?.focus({ preventScroll: true });
  }
  return (
    <StickyHeader>
      <div class="page-heading cd-header-heading">
        <button
          class="edition-switch"
          type="button"
          role="switch"
          data-optical-mode=""
          disabled={props.disabled || !props.onChange}
          aria-checked={props.dvd}
          aria-label={t("Lecteur DVD")}
          title="CD / DVD"
          onClick={(event) => void change(!props.dvd, event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              void change(event.key === "ArrowRight", event.currentTarget);
            }
          }}
        >
          <span aria-hidden="true">CD</span>
          <span aria-hidden="true">DVD</span>
        </button>
        <div class="cd-header-actions">{props.children}</div>
      </div>
    </StickyHeader>
  );
}
