import { createUniqueId } from "solid-js";
import { ActionButton } from "./ActionButton";
import { t } from "../i18n";
/** Stored secrets are never returned to the form; deletion unlocks replacement. */
export function ApiKeyField(props: {
  label: string;
  value: string;
  configured: boolean;
  disabled: boolean;
  busy: boolean;
  removable: boolean;
  onInput: (value: string) => void;
  onSave: (remove: boolean) => void;
}) {
  const id = createUniqueId();
  const canSave = () => !props.disabled && !props.busy && !props.configured && !!props.value.trim();
  return (
    <form
      class="api-key-field"
      method="post"
      aria-label={props.label}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave()) props.onSave(false);
      }}
    >
      <label for={id} classList={{ "service-configured": props.configured }}>
        {props.label} · {props.configured ? t("configurée") : t("absente")}
      </label>
      <div class="api-key-controls">
        <input
          id={id}
          name="api-key"
          type="password"
          autocomplete="off"
          placeholder={props.configured ? t("Clé enregistrée") : ""}
          value={props.value}
          disabled={props.disabled || props.busy || props.configured}
          onInput={(event) => props.onInput(event.currentTarget.value)}
        />
        <ActionButton type="submit" icon="check" busy={props.busy} disabled={!canSave()}>
          {t("Enregistrer")}
        </ActionButton>
        <ActionButton
          type="button"
          icon="trash"
          disabled={props.disabled || props.busy || !props.removable}
          onClick={() => props.onSave(true)}
        >
          {t("Supprimer la clé")}
        </ActionButton>
      </div>
    </form>
  );
}
