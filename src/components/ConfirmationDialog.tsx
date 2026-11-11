import type { JSX } from "solid-js";
import { createUniqueId, onMount, onCleanup } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
/** Native top-layer confirmation escapes scrolling containers and navigation layers. */
export function ConfirmationDialog(props: {
  class?: string;
  title: string;
  description: string;
  confirmLabel: string;
  children?: JSX.Element;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  let dialog: HTMLDialogElement | undefined, cancel: HTMLButtonElement | undefined;
  const id = createUniqueId();
  onMount(() => {
    dialog?.showModal();
    cancel?.focus();
  });
  onCleanup(() => dialog?.close());
  return (
    <Portal>
      <dialog
        ref={(value) => {
          dialog = value;
        }}
        class={`confirmation-dialog ${props.class ?? ""}`}
        role="alertdialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            props.onCancel();
          }
        }}
        onCancel={(event) => {
          event.preventDefault();
          props.onCancel();
        }}
      >
        <h2 id={`${id}-title`}>{props.title}</h2>
        <p id={`${id}-description`}>{props.description}</p>
        {props.children}
        <div class="confirmation-actions">
          <Button
            type="button"
            ref={(value) => {
              cancel = value;
            }}
            onClick={props.onCancel}
          >
            {t("Annuler")}
          </Button>
          <Button type="button" tone="primary" onClick={props.onConfirm}>
            {props.confirmLabel}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
