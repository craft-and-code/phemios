import { createUniqueId, onMount, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import { Feedback } from "./Feedback";
import { ActionButton } from "./ActionButton";
import { PodcastSubscribeForm } from "./PodcastSubscribeForm";
/** Opening a public feed previews episodes; subscribing remains a separate action. */
export function PodcastFeedDialog(props: {
  error?: string;
  url: string;
  busy: boolean;
  disabled: boolean;
  onInput: (url: string) => void;
  onPreview: () => void;
  onClose: () => void;
}) {
  let dialog: HTMLDialogElement | undefined;
  const heading = createUniqueId();
  onMount(() => dialog?.showModal());
  onCleanup(() => dialog?.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog podcast-feed-dialog"
        aria-labelledby={heading}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            props.onClose();
          }
        }}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <h2 id={heading}>{t("Ouvrir un flux")}</h2>
        <p class="muted">{t("Consultez et écoutez les épisodes avant de vous abonner.")}</p>
        <Feedback error message={props.error ?? ""} />
        <PodcastSubscribeForm
          mode="preview"
          url={props.url}
          busy={props.busy}
          disabled={props.disabled}
          onInput={props.onInput}
          onSubscribe={props.onPreview}
        />
        <div class="confirmation-actions">
          <ActionButton onClick={props.onClose}>{t("Fermer")}</ActionButton>
        </div>
      </dialog>
    </Portal>
  );
}
