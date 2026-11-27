import { Show } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { Feedback } from "./Feedback";

/** Retain the named target and a retryable refusal until explicit cancellation or confirmation. */
export function AccountDeleteView(props: {
  username: string;
  disabled: boolean;
  confirming: boolean;
  busy: boolean;
  error: string;
  onOpen: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <ActionButton
        type="button"
        icon="trash"
        disabled={props.disabled || props.busy}
        title={
          props.disabled
            ? t("Connectez-vous avec un autre administrateur actif pour supprimer ce compte.")
            : undefined
        }
        onClick={props.onOpen}
      >
        {t("Supprimer le compte")}
      </ActionButton>
      <Show when={props.confirming}>
        <ConfirmationDialog
          title={t("Supprimer le compte {0} ?", props.username)}
          description={t(
            "L’accès et les clés de ce compte seront supprimés. Ses données personnelles seront conservées. Un compte recréé aura une nouvelle identité.",
          )}
          confirmLabel={t("Supprimer le compte")}
          busy={props.busy}
          onCancel={props.onCancel}
          onConfirm={props.onConfirm}
        >
          <Feedback error persistent message={props.error} />
        </ConfirmationDialog>
      </Show>
    </>
  );
}

/** Explain the protected bootstrap login where its absent password editor would be misleading. */
export function ManagedAccountHelp() {
  return (
    <p class="muted">
      {t(
        "Phémios gère un mot de passe secret pour le compte de base. Initialisez ce compte avec votre identifiant et votre mot de passe avant de créer d’autres comptes. Toutes vos données personnelles sont conservées dans ce même compte administrateur.",
      )}
    </p>
  );
}
