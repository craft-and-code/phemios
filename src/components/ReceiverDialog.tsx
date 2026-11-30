import { IconButton } from "../../packages/ui/IconButton";
import { createUniqueId, onMount, onCleanup, Show, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import { Icon } from "./Icon";
import "./ReceiverDialog.css";

export function ReceiverButton(props: {
  receiver: "AirPlay" | "Chromecast";
  withLabel?: boolean | undefined;
  active?: boolean;
  onOpen: () => void;
}) {
  return (
    <Show
      when={props.withLabel}
      fallback={
        <IconButton
          class="icon-button quiet"
          label={props.receiver}
          icon={<Icon name={props.receiver === "AirPlay" ? "airplay" : "cast"} />}
          aria-haspopup="dialog"
          aria-pressed={props.active}
          onClick={props.onOpen}
        />
      }
    >
      <button
        type="button"
        class="action-button action-button-with-icon"
        aria-label={props.receiver}
        aria-haspopup="dialog"
        aria-pressed={props.active}
        onClick={props.onOpen}
      >
        <Icon name={props.receiver === "AirPlay" ? "airplay" : "cast"} />
        {props.receiver}
      </button>
    </Show>
  );
}

/** Audio output controls share one ordered row, including wrapped native presentation buttons. */
export function ReceiverActions(props: { airplay?: JSX.Element; chromecast?: JSX.Element }) {
  return (
    <div class="audio-receiver-actions" role="group" aria-label={t("Diffusion")}>
      {props.airplay}
      {props.chromecast}
    </div>
  );
}

/** Keep receiver pairing in the native dialog top layer above the Playback stage. */
export function ReceiverDialog(props: {
  title: string;
  class?: string;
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
        class={`confirmation-dialog receiver-dialog ${props.class ?? ""}`}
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
