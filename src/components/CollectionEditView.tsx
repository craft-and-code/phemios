import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
/** Shared inline definition form; Aède validates and commits name/rule atomically. */
export function CollectionEditView(props: {
  name: string;
  expression: string;
  kind: "smart" | "manual";
  busy: boolean;
  error: string;
  onName: (value: string) => void;
  onExpression: (value: string) => void;
  onSave: () => void;
  onAdvanced?: (() => void) | undefined;
  onClose: () => void;
  children?: JSX.Element;
}) {
  return (
    <section class="collection-inline-editor" aria-label={t("Modifier la collection")}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          props.onSave();
        }}
      >
        <div class="section-heading">
          <h3>{t("Modifier la collection")}</h3>
          <button
            type="button"
            class="icon-button quiet"
            aria-label={t("Fermer")}
            disabled={props.busy}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <label>
          {t("Nom de la collection")}
          <input
            required
            maxlength="256"
            value={props.name}
            disabled={props.busy}
            onInput={(event) => props.onName(event.currentTarget.value)}
          />
        </label>
        <Show when={props.kind === "smart"}>
          <label>
            {t("Règle Aède")}
            <textarea
              required
              rows="4"
              value={props.expression}
              disabled={props.busy}
              onInput={(event) => props.onExpression(event.currentTarget.value)}
            />
          </label>
          <button
            type="button"
            class="collection-advanced-edit"
            disabled={props.busy || !props.onAdvanced}
            onClick={props.onAdvanced}
          >
            {t("Modifier dans la Recherche avancée")}
          </button>
          <small>
            {t(
              "Modifiez les critères enregistrés. La collection suivra les nouveaux résultats après l’enregistrement.",
            )}
          </small>
        </Show>
        <Feedback persistent error message={props.error} />
        <div class="annotation-edit-actions">
          <button class="primary" disabled={props.busy}>
            {t("Enregistrer les modifications")}
          </button>
          <button class="quiet" type="button" disabled={props.busy} onClick={props.onClose}>
            {t("Fermer")}
          </button>
        </div>
      </form>
      <Show when={props.kind === "manual"}>{props.children}</Show>
    </section>
  );
}
