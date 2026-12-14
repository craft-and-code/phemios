import { createEffect, createSignal, createUniqueId, on, onCleanup, onMount, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import { validCollectionName } from "../navigation/collection-menu";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";

/** Name and save the tracks explicitly selected in the workshop. */
export function CollectionWorkshopDialog(props: {
  source: string;
  count: number;
  saving: boolean;
  error: string;
  savedHref: string;
  onSaved: () => void;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const title = createUniqueId();
  const nameHint = createUniqueId();
  const [name, setName] = createSignal("");
  let dialog: HTMLDialogElement | undefined;
  let nameInput: HTMLInputElement | undefined;
  let opener: HTMLElement | undefined;
  onMount(() => {
    if (document.activeElement instanceof HTMLElement) opener = document.activeElement;
    dialog?.showModal();
    nameInput?.focus();
  });
  createEffect(
    on(
      () => props.saving,
      (saving, wasSaving) => {
        if (wasSaving && !saving && props.error && !props.savedHref) nameInput?.focus();
      },
    ),
  );
  onCleanup(() => {
    dialog?.close();
    queueMicrotask(() => {
      if (opener?.isConnected && document.activeElement === document.body) opener.focus();
    });
  });
  const nameValid = () => validCollectionName(name().trim());
  const oversizedName = () => !!name().trim() && !nameValid();
  const valid = () => nameValid() && props.count > 0;
  return (
    <Portal>
      <dialog
        ref={(node) => {
          dialog = node;
        }}
        class="workshop-dialog"
        aria-labelledby={title}
        onCancel={(event) => {
          event.preventDefault();
          if (!props.saving) props.onClose();
        }}
      >
        <form
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid() && !props.saving && !props.savedHref) props.onSave(name().trim());
          }}
        >
          <h2 id={title}>
            {t("Créer une collection ·")} {props.source}
          </h2>
          <Show when={!props.savedHref}>
            <label>
              {t("Nom de la collection")}
              <input
                ref={(node) => {
                  nameInput = node;
                }}
                name="name"
                required
                maxLength={256}
                value={name()}
                aria-invalid={oversizedName() || undefined}
                aria-describedby={oversizedName() ? nameHint : undefined}
                disabled={props.saving}
                onInput={(event) => setName(event.currentTarget.value)}
              />
            </label>
            <Show when={oversizedName()}>
              <small id={nameHint}>
                {t("Le nom de la collection doit contenir de 1 à 256 octets.")}
              </small>
            </Show>
            <p>{props.count === 1 ? t("1 piste gardée") : t("{0} pistes gardées", props.count)}</p>
          </Show>
          <Feedback persistent error={!props.savedHref} message={props.error} />
          <div class="workshop-dialog-actions">
            <ActionButton type="button" disabled={props.saving} onClick={props.onClose}>
              {props.savedHref ? t("Fermer") : t("Annuler")}
            </ActionButton>
            <Show
              when={props.savedHref}
              fallback={
                <ActionButton
                  class="primary"
                  type="submit"
                  busy={props.saving}
                  disabled={!valid() || props.saving}
                >
                  {t("Créer la collection")}
                </ActionButton>
              }
            >
              <ActionButton class="primary" type="button" onClick={props.onSaved}>
                {t("Voir la collection")}
              </ActionButton>
            </Show>
          </div>
        </form>
      </dialog>
    </Portal>
  );
}
