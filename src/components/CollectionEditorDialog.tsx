import { onMount, onCleanup, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
/** The native top layer gives the same editor a contained, scrollable workspace above navigation. */
export function CollectionEditorDialog(props: {
  busy: boolean;
  onClose: () => void;
  children: JSX.Element;
}) {
  let dialog: HTMLDialogElement | undefined;
  onMount(() => dialog?.showModal());
  onCleanup(() => dialog?.close());
  const close = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!props.busy) props.onClose();
  };
  return (
    <Portal>
      <dialog
        ref={(value) => {
          dialog = value;
        }}
        class="confirmation-dialog collection-editor-dialog"
        aria-label={t("Modifier la collection")}
        onCancel={close}
        onKeyDown={(event) => {
          if (event.key === "Escape") close(event);
        }}
      >
        {props.children}
      </dialog>
    </Portal>
  );
}
