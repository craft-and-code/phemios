import { Feedback } from "../Feedback";
import { IconButton } from "../../../packages/ui/IconButton";
import { createSignal, createUniqueId, For, Show, onMount, onCleanup, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import {
  alarmDate,
  alarmDateInput,
  validateAlarmDeadline,
  type PlaybackAlarm,
} from "../../library/alarm-model";
import type { QueueSearchItem } from "../../library/queue-search";
import { CheckboxRow } from "../../../packages/ui/CheckboxRow";
import { locale, t } from "../../i18n";
import type { WeeklyAlarm } from "../../library/alarm-calendar";
/** Pure modal: the host supplies the canonical catalogue picker and scheduling intent. */
export function AlarmDialog(props: {
  picker: (select: (item: QueueSearchItem) => void) => JSX.Element;
  editing?: PlaybackAlarm | undefined;
  error?: string | undefined;
  osSupported?: boolean | undefined;
  osReason?: string | undefined;
  onSave: (
    at: number | undefined,
    selection: QueueSearchItem,
    os: boolean,
    options?: { name?: string; repeat?: WeeklyAlarm },
  ) => Promise<boolean>;
  onClose: () => void;
}) {
  const previous = props.editing;
  const [initialDate, initialTime] = previous ? alarmDateInput(previous.at).split("T") : [];
  const [selection, setSelection] = createSignal<QueueSearchItem | undefined>(previous?.selection),
    [error, setError] = createSignal(""),
    [dateError, setDateError] = createSignal(""),
    [timeError, setTimeError] = createSignal(""),
    [musicError, setMusicError] = createSignal(false),
    [os, setOs] = createSignal(previous?.os === true),
    [name, setName] = createSignal(previous?.name ?? ""),
    [weekdays, setWeekdays] = createSignal<number[]>(previous?.repeat?.weekdays ?? []),
    [holidays, setHolidays] = createSignal(previous?.repeat?.skipHolidays ?? false),
    [busy, setBusy] = createSignal(false);
  const heading = createUniqueId(),
    form = createUniqueId(),
    dateField = createUniqueId(),
    dateMessage = createUniqueId(),
    dateHint = createUniqueId(),
    timeField = createUniqueId(),
    timeMessage = createUniqueId(),
    musicHeading = createUniqueId(),
    musicMessage = createUniqueId();
  let dialog!: HTMLDialogElement,
    dateInput!: HTMLInputElement,
    timeInput!: HTMLInputElement,
    musicTitle!: HTMLHeadingElement;
  const recurring = () => weekdays().length > 0;
  function schedule() {
    const now = Date.now(),
      today = alarmDateInput(now).slice(0, 10),
      date = dateInput.value || today,
      time = timeInput.value;
    let dateIssue =
      !recurring() && dateInput.validity.badInput ? t("Date de réveil invalide.") : "";
    let timeIssue = !time ? t("Choisissez une heure.") : "";
    let at: number | undefined;
    if (!recurring() && !dateIssue && !timeIssue) {
      try {
        at = alarmDate(`${date}T${time}`);
      } catch (failure) {
        timeIssue = failure instanceof Error ? failure.message : String(failure);
      }
      if (at !== undefined) {
        try {
          validateAlarmDeadline(at, now, os() && (!previous?.os || previous.at !== at));
        } catch (failure) {
          const message = failure instanceof Error ? failure.message : String(failure);
          if (date === today)
            timeIssue = at <= now ? t("Choisissez une heure à venir ou une autre date.") : message;
          else dateIssue = message;
        }
      }
    }
    return { at, time, dateIssue, timeIssue };
  }
  function clearResolvedErrors() {
    if (!dateError() && !timeError()) return;
    const { dateIssue, timeIssue } = schedule();
    if (!dateIssue) setDateError("");
    if (!timeIssue) setTimeError("");
  }
  const weekdayLabel = (weekday: number) =>
    new Intl.DateTimeFormat(locale(), { weekday: "long", timeZone: "UTC" }).format(
      Date.UTC(2026, 0, 4 + weekday),
    );
  const choose = (item: QueueSearchItem) => {
    if (busy()) return;
    setSelection(item);
    setMusicError(false);
    setError("");
  };
  function close() {
    dialog.close();
    props.onClose();
  }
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
          if (!busy()) close();
        }}
      >
        <div class="home-avatar-editor-heading">
          <h2 id={heading}>{t(previous ? "Modifier le réveil" : "Ajouter un réveil")}</h2>
          <IconButton
            class="icon-button quiet"
            type="button"
            label={t("Fermer")}
            disabled={busy()}
            onClick={close}
            icon={<Icon name="close" />}
          />
        </div>
        <p class="muted">
          {t("Réveil à l’heure locale de cet ordinateur. Le compte doit être disponible.")}
        </p>
        <form
          id={form}
          method="post"
          aria-labelledby={heading}
          novalidate
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy()) return;
            setError("");
            const { at, time, dateIssue, timeIssue } = schedule();
            setDateError(dateIssue);
            setTimeError(timeIssue);
            if (dateIssue || timeIssue) {
              (dateIssue ? dateInput : timeInput).focus();
              return;
            }
            const row = selection();
            if (!row) {
              setMusicError(true);
              musicTitle.focus();
              return;
            }
            setBusy(true);
            try {
              const repeat = recurring()
                ? { weekdays: weekdays(), time, skipHolidays: holidays() }
                : undefined;
              if (
                await props.onSave(at, row, os() && !repeat, {
                  ...(name().trim() ? { name: name().trim() } : {}),
                  ...(repeat ? { repeat } : {}),
                })
              )
                close();
              else setError(props.error || t("Le réveil n’a pas pu être enregistré. Réessayez."));
            } catch (failure) {
              setError(failure instanceof Error ? failure.message : String(failure));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {t("Nom du réveil (facultatif)")}
            <input
              name="name"
              type="text"
              maxlength={100}
              autofocus
              value={name()}
              disabled={busy()}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <div class="home-alarm-date-fields">
            <div class="home-alarm-date-field" hidden={recurring()}>
              <label for={dateField}>{t("Date")}</label>
              <input
                id={dateField}
                ref={(element) => {
                  dateInput = element;
                }}
                name="date"
                type="date"
                value={initialDate}
                aria-invalid={!!dateError()}
                aria-describedby={dateError() ? dateMessage : dateHint}
                disabled={recurring() || busy()}
                onInput={clearResolvedErrors}
                onChange={clearResolvedErrors}
              />
              <Show when={dateError()}>
                <small id={dateMessage} class="home-alarm-field-error">
                  {dateError()}
                </small>
              </Show>
              <Show when={!dateError()}>
                <small id={dateHint} class="muted">
                  {t("Date du jour si le champ est vide.")}
                </small>
              </Show>
            </div>
            <div class="home-alarm-date-field">
              <label for={timeField}>{t("Heure")}</label>
              <input
                id={timeField}
                ref={(element) => {
                  timeInput = element;
                }}
                name="time"
                type="time"
                value={previous?.repeat?.time ?? initialTime}
                required
                aria-invalid={!!timeError()}
                aria-describedby={timeError() ? timeMessage : undefined}
                disabled={busy()}
                onInput={clearResolvedErrors}
                onChange={clearResolvedErrors}
              />
              <Show when={timeError()}>
                <small id={timeMessage} class="home-alarm-field-error">
                  {timeError()}
                </small>
              </Show>
            </div>
          </div>
          <fieldset class="home-alarm-repeat" disabled={busy()}>
            <legend>{t("Répéter chaque semaine")}</legend>
            <div class="home-alarm-weekdays">
              <For each={[1, 2, 3, 4, 5, 6, 0]}>
                {(day) => (
                  <CheckboxRow
                    checked={weekdays().includes(day)}
                    onChange={(event) => {
                      setWeekdays((days) =>
                        event.currentTarget.checked
                          ? [...days, day]
                          : days.filter((value) => value !== day),
                      );
                      clearResolvedErrors();
                    }}
                  >
                    {weekdayLabel(day)}
                  </CheckboxRow>
                )}
              </For>
            </div>
            <Show when={recurring()}>
              <CheckboxRow
                checked={holidays()}
                onChange={(event) => setHolidays(event.currentTarget.checked)}
              >
                {t("Ignorer les jours fériés nationaux")}
              </CheckboxRow>
            </Show>
          </fieldset>
          <Show
            when={!recurring()}
            fallback={
              <p class="muted">{t("Un réveil récurrent nécessite que Phémios reste ouvert.")}</p>
            }
          >
            <CheckboxRow
              checked={os()}
              disabled={(!props.osSupported && !os()) || busy()}
              onChange={(event) => {
                setOs(event.currentTarget.checked);
                clearResolvedErrors();
              }}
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
          </Show>
        </form>
        <section class="home-alarm-music" aria-labelledby={musicHeading}>
          <h3
            id={musicHeading}
            ref={(element) => {
              musicTitle = element;
            }}
            tabindex="-1"
            aria-describedby={musicError() ? musicMessage : undefined}
          >
            {t("Musique du réveil")}
          </h3>
          <Show
            when={selection()}
            fallback={
              <>
                <p
                  id={musicMessage}
                  role={musicError() ? "alert" : undefined}
                  class={musicError() ? "home-alarm-field-error" : "muted"}
                >
                  {t("Choisissez la musique à lancer pour ce réveil.")}
                </p>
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
        <Show when={error()}>
          <Feedback error inline message={error()} />
        </Show>
        <div class="confirmation-actions home-alarm-actions">
          <Button type="submit" form={form} busy={busy()}>
            {t(previous ? "Enregistrer les modifications" : "Programmer le réveil")}
          </Button>
          <Button class="quiet" type="button" disabled={busy()} onClick={close}>
            {t("Annuler")}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
