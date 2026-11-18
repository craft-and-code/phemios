import { createUniqueId, onMount, onCleanup, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import { Icon } from "./Icon";
import "./ReceiverDialog.css";

/** Keep receiver pairing in the native dialog top layer above the Playback stage. */
export function ReceiverDialog(props: {
  title: string;
  onClose: () => void;
  children: JSX.Element;
}) {
  const heading = createUniqueId();
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog receiver-dialog"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <header class="section-heading">
          <h2 id={heading}>{props.title}</h2>
          <button
            type="button"
            class="icon-button quiet icon-close"
            aria-label={t("Fermer")}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        {props.children}
      </dialog>
    </Portal>
  );
}
