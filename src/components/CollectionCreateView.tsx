import { ChoiceSelect } from "./ChoiceSelect";
import { Show } from "solid-js";
import { t } from "../i18n";
import { CollectionFreezeToggle } from "./CollectionFreezeToggle";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
/** Selection snapshot choice shared by the native pop-in and its browser scenarios. */
export function CollectionCreateView(props: {
  source: "local" | "server";
  name: string;
  freeze: boolean;
  busy: boolean;
  writable: boolean;
  error: string;
  onName: (value: string) => void;
  onFreeze: (value: boolean) => void;
  onClose: () => void;
  onSave: () => void;
  onClearError: () => void;
  resultScope?: {
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  };
}) {
  return (
    <form
      class="collection-create-form"
      method="post"
      aria-label={t("Créer une collection")}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave();
      }}
    >
      <div class="section-heading">
        <h2>
          {t("Créer une collection ·")} {props.source === "local" ? t("Local") : t("Serveur")}
        </h2>
        <button
          type="button"
          class="icon-button quiet icon-close"
          aria-label={t("Fermer")}
          disabled={props.busy}
          onClick={props.onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <p>{t("Choisissez une collection évolutive ou figez ses pistes actuelles.")}</p>
      <label class="collection-create-name">
        {t("Nom")}
        <input
          autofocus
          name="name"
          required
          maxlength="128"
          value={props.name}
          disabled={props.busy}
          onInput={(event) => props.onName(event.currentTarget.value)}
        />
      </label>
      <Show when={props.resultScope}>
        {(scope) => (
          <label>
            {t("Résultats à inclure")}
            <ChoiceSelect
              label={t("Résultats à inclure")}
              value={scope().value}
              options={scope().options}
              onChange={scope().onChange}
              disabled={props.busy}
            />
          </label>
        )}
      </Show>
      <CollectionFreezeToggle
        checked={props.freeze}
        disabled={props.busy}
        onChange={props.onFreeze}
      />
      <div class="collection-create-actions">
        <button type="submit" class="primary" disabled={!props.writable || props.busy}>
          <Show when={props.busy}>
            <span class="spinner" />
          </Show>
          {t("Créer la collection")}
        </button>
      </div>
      <Feedback error message={props.error} onClose={props.onClearError} />
    </form>
  );
}
