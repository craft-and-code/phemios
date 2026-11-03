import { createSignal, createUniqueId, Show, onMount, onCleanup, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import { alarmDate } from "../../library/alarm-model";
import type { QueueSearchItem } from "../../library/queue-search";
import { CheckboxRow } from "../../../packages/ui/CheckboxRow";
import { t } from "../../i18n";
/** Pure modal: the host supplies the canonical catalogue picker and scheduling intent. */
export function AlarmDialog(props: {
  picker: (select: (item: QueueSearchItem) => void) => JSX.Element;
  error?: string | undefined;
  osSupported?: boolean | undefined;
  osReason?: string | undefined;
  onCreate: (at: number, selection: QueueSearchItem, os: boolean) => Promise<boolean>;
  onClose: () => void;
}) {
  const [selection, setSelection] = createSignal<QueueSearchItem>(),
    [error, setError] = createSignal(""),
    [os, setOs] = createSignal(false),
    [busy, setBusy] = createSignal(false);
  const heading = createUniqueId(),
    form = createUniqueId(),
    musicHeading = createUniqueId();
  let dialog!: HTMLDialogElement, dateInput!: HTMLInputElement;
  const choose = (item: QueueSearchItem) => {
    setSelection(item);
    setError("");
  };
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog home-alarm-dialog"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <div class="home-avatar-editor-heading">
          <h2 id={heading}>{t("Ajouter un réveil")}</h2>
          <button
            class="icon-button quiet"
            type="button"
            aria-label={t("Fermer")}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <p class="muted">
          {t(
            "Réveil ponctuel, à l’heure locale de cet ordinateur. Le compte et la bibliothèque doivent être disponibles.",
          )}
        </p>
        <form
          id={form}
          novalidate
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy()) return;
            const raw = dateInput.value;
            setError("");
            setBusy(true);
            try {
              if (!raw) throw Error(t("Choisissez une date et une heure."));
              const at = alarmDate(raw),
                row = selection();
              if (!row) throw Error(t("Choisissez la musique à lancer pour ce réveil."));
              if (await props.onCreate(at, row, os())) props.onClose();
              else setError(props.error || t("Le réveil n’a pas pu être enregistré. Réessayez."));
            } catch (failure) {
              setError(failure instanceof Error ? failure.message : String(failure));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {t("Date et heure")}
            <input
              ref={(element) => {
                dateInput = element;
              }}
              type="datetime-local"
              required
              disabled={busy()}
            />
          </label>
          <CheckboxRow
            checked={os()}
            disabled={!props.osSupported || busy()}
            onChange={(event) => setOs(event.currentTarget.checked)}
          >
            {t("Lancer Phémios si l’application est fermée (macOS)")}
          </CheckboxRow>
          <p class="muted">
            {props.osSupported
              ? t(
                  "La session macOS doit rester ouverte. Délai : une minute à 360 jours. Une tâche launchd ne réveille pas le Mac.",
                )
              : props.osReason ||
                t(
                  "Le lancement système nécessite une App Phémios installée sur macOS et sa prochaine reconstruction.",
                )}
          </p>
        </form>
        <section class="home-alarm-music" aria-labelledby={musicHeading}>
          <h3 id={musicHeading}>{t("Musique du réveil")}</h3>
          <Show
            when={selection()}
            fallback={
              <>
                <p class="muted">{t("Choisissez la musique à lancer pour ce réveil.")}</p>
                {props.picker(choose)}
              </>
            }
          >
            {(item) => (
              <div class="home-alarm-selection">
                <strong>{item().title}</strong>
                <Button
                  class="quiet"
                  type="button"
                  disabled={busy()}
                  onClick={() => {
                    setSelection(undefined);
                    setError("");
                  }}
                >
                  {t("Changer la sélection")}
                </Button>
              </div>
            )}
          </Show>
        </section>
        <Show when={error() || props.error}>
          <p role="alert">{error() || props.error}</p>
        </Show>
        <div class="confirmation-actions home-alarm-actions">
          <Button type="submit" form={form} busy={busy()}>
            {t("Programmer le réveil")}
          </Button>
          <Button class="quiet" type="button" onClick={props.onClose}>
            {t("Annuler")}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
