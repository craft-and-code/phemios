import { Feedback } from "./Feedback";
import { createSignal, createUniqueId, onMount, onCleanup, For, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../packages/ui/Button";
import { t } from "../i18n";
import type { CalendarSource } from "../home/calendar";
/** URLs are an explicit secret input and are cleared after addition; stored links never return to this view. */
export function HomeCalendarDialog(props: {
  sources: readonly CalendarSource[];
  busy: boolean;
  canEdit: boolean;
  error: string;
  onClose: () => void;
  onAdd: (name: string, url: string) => Promise<boolean | undefined>;
  onRemove: (id: number) => Promise<boolean | undefined>;
}) {
  let dialog!: HTMLDialogElement;
  const heading = createUniqueId();
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  const [name, setName] = createSignal(""),
    [url, setUrl] = createSignal("");
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog home-calendar-dialog"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <h2 id={heading}>{t("Mes calendriers")}</h2>
        <p>{t("Abonnements ICS en lecture seule : Apple/iCloud, Google Agenda et Outlook.")}</p>
        <p class="muted">
          {t(
            "Utilisez le lien d’abonnement ICS du calendrier. Il peut donner accès à vos évènements : il reste privé sur cet ordinateur, séparé des préférences synchronisées.",
          )}
        </p>
        <ul class="home-calendar-sources">
          <For each={props.sources}>
            {(row) => (
              <li>
                <span>{row.name}</span>
                <Button
                  class="quiet"
                  disabled={props.busy || !props.canEdit}
                  onClick={async () => {
                    await props.onRemove(row.id);
                    if (dialog.open) dialog.querySelector<HTMLInputElement>("input")?.focus();
                  }}
                >
                  {t("Retirer")}
                </Button>
              </li>
            )}
          </For>
        </ul>
        <form
          method="post"
          aria-label={t("Ajouter le calendrier")}
          onSubmit={(event) => {
            event.preventDefault();
            if (props.busy || !props.canEdit || !name().trim() || !url().trim()) return;
            const link = url(),
              label = name();
            setUrl("");
            void props.onAdd(label, link);
          }}
        >
          <label>
            {t("Nom du calendrier")}
            <input
              name="calendarName"
              required
              value={name()}
              maxlength={120}
              disabled={props.busy || !props.canEdit}
              onInput={(e) => setName(e.currentTarget.value)}
            />
          </label>
          <label>
            {t("Lien d’abonnement ICS")}
            <input
              name="calendarUrl"
              required
              type="password"
              autocomplete="off"
              spellcheck={false}
              value={url()}
              disabled={props.busy || !props.canEdit}
              onInput={(e) => setUrl(e.currentTarget.value)}
              placeholder="https://…/calendar.ics"
            />
          </label>
          <Show when={props.error}>
            <Feedback error message={props.error} />
          </Show>
          <div class="confirmation-actions">
            <Button type="submit" disabled={props.busy || !props.canEdit}>
              {t("Ajouter le calendrier")}
            </Button>
            <Button class="quiet" onClick={props.onClose}>
              {t("Fermer")}
            </Button>
          </div>
        </form>
      </dialog>
    </Portal>
  );
}
