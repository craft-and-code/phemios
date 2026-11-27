import { Show } from "solid-js";
import { t } from "../i18n";
import { ChoiceSelect } from "./ChoiceSelect";
import { RoleHelp } from "./RoleHelp";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { Feedback } from "./Feedback";

/** Role selection remains unchanged until the administrator confirms the promotion. */
export function AccountRoleControl(props: {
  username: string;
  role: string;
  disabled: boolean;
  confirming: boolean;
  busy: boolean;
  error: string;
  onRole: (role: string) => void;
  onOpen: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div class="account-role">
      <RoleHelp />
      <ChoiceSelect
        label={t("Rôle")}
        value={props.role}
        disabled={props.disabled || props.busy}
        onChange={(value) => {
          if (value === props.role) return;
          if (value === "admin") props.onOpen();
          else props.onRole(value);
        }}
        options={[
          { value: "admin", label: t("Administrateur") },
          { value: "user", label: t("Utilisateur") },
          { value: "auditor", label: t("Auditeur") },
        ]}
      />
      <Show when={props.confirming}>
        <ConfirmationDialog
          title={t("Passer {0} en administrateur ?", props.username)}
          description={t(
            "Ce compte recevra les droits d’administration d’Aède. Toutes ses restrictions seront levées : contenus et menus masqués, horaires, quotas, radios et podcasts. Ses données personnelles seront conservées. Ses sessions actuelles seront révoquées.",
          )}
          confirmLabel={t("Passer administrateur")}
          busy={props.busy}
          onConfirm={props.onConfirm}
          onCancel={props.onCancel}
        >
          <Feedback error persistent message={props.error} />
        </ConfirmationDialog>
      </Show>
    </div>
  );
}
