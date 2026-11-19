import { createUniqueId, onMount, onCleanup, Show, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import { Icon } from "./Icon";
import "./ReceiverDialog.css";

export function ReceiverButton(props: {
  receiver: "AirPlay" | "Chromecast";
  withLabel?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      class={props.withLabel ? "action-button action-button-with-icon" : "icon-button quiet"}
      aria-label={props.receiver}
      title={props.receiver}
      aria-haspopup="dialog"
      onClick={props.onOpen}
    >
      <Icon name={props.receiver === "AirPlay" ? "airplay" : "cast"} />
      <Show when={props.withLabel}>{props.receiver}</Show>
    </button>
  );
}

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
