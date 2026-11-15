import { Show } from "solid-js";
import { t } from "../i18n";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";

/** A modal confirmation leaves the cover and its controls in place until deletion succeeds. */
export function DeleteCollectionView(props: {
  name: string;
  disabled?: boolean;
  confirming: boolean;
  busy?: boolean;
  error?: string;
  onOpen: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const title = () => t("Supprimer la collection {0}", props.name);
  return (
    <>
      <button
        type="button"
        class="icon-button quiet"
        aria-label={title()}
        title={title()}
        aria-haspopup="dialog"
        disabled={props.disabled || props.busy}
        onClick={props.onOpen}
      >
        <Icon name="trash" />
      </button>
      <Show when={props.confirming}>
        <ConfirmationDialog
          title={title()}
          description={t(
            "Les albums et les titres de cette collection resteront dans votre bibliothèque.",
          )}
          confirmLabel={t("Supprimer")}
          busy={props.busy}
          onCancel={props.onCancel}
          onConfirm={props.onConfirm}
        >
          <Show when={props.error}>
            {(message) => <Feedback error persistent message={message()} />}
          </Show>
        </ConfirmationDialog>
      </Show>
    </>
  );
}
