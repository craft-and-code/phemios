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
  busy?: boolean | undefined;
  confirmDisabled?: boolean | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  let dialog: HTMLDialogElement | undefined;
  const id = createUniqueId();
  onMount(() => dialog?.showModal());
  onCleanup(() => dialog?.close());
  function cancel() {
    if (props.busy) return;
    dialog?.close();
    props.onCancel();
  }
  return (
    <Portal>
      <dialog
        ref={(value) => {
          dialog = value;
        }}
        class={`confirmation-dialog ${props.class ?? ""}`}
        role="alertdialog"
        aria-busy={props.busy || undefined}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onCancel={(event) => {
          event.preventDefault();
          cancel();
        }}
      >
        <h2 id={`${id}-title`}>{props.title}</h2>
        <p id={`${id}-description`}>{props.description}</p>
        {props.children}
        <div class="confirmation-actions">
          <Button type="button" autofocus disabled={props.busy} onClick={cancel}>
            {t("Annuler")}
          </Button>
          <Button
            type="button"
            tone="primary"
            busy={props.busy}
            disabled={props.busy || props.confirmDisabled}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
