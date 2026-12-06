import { Feedback } from "../Feedback";
import { IconButton } from "../../../packages/ui/IconButton";
import {
  createEffect,
  createSignal,
  createUniqueId,
  onCleanup,
  onMount,
  For,
  Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import { t } from "../../i18n";
import type { SleepTimerView } from "../../library/sleep-timer";
import "./SleepTimerControl.css";
export function formatSleepRemaining(milliseconds: number) {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
/** Both the Clock action and header status consume the same provider-owned timer and editor. */
export function SleepTimerControl(props: {
  timer: SleepTimerView;
  identity?: unknown;
  presentation?: "status";
}) {
  const [open, setOpen] = createSignal(false);
  const details = createUniqueId();
  createEffect(() => {
    void props.identity;
    setOpen(false);
  });
  return (
    <>
      <Show
        when={props.presentation === "status"}
        fallback={
          <IconButton
            type="button"
            class="icon-button quiet home-sleep-toggle"
            classList={{ active: props.timer.phase !== "idle" }}
            label={t("Minuterie de veille")}
            title={t("Minuterie de veille")}
            aria-pressed={props.timer.phase !== "idle"}
            aria-haspopup="dialog"
            aria-expanded={open()}
            onClick={() => setOpen(true)}
            icon={<Icon name="sleep" />}
          />
        }
      >
        <Show when={props.timer.phase !== "idle" || props.timer.error}>
          <Button
            class="quiet home-schedule-status"
            aria-label={t("Régler la veille")}
            aria-describedby={details}
            title={props.timer.error || undefined}
            aria-haspopup="dialog"
            aria-expanded={open()}
            onClick={() => setOpen(true)}
          >
            {props.timer.phase === "idle"
              ? t("Veille interrompue")
              : props.timer.phase === "fading"
                ? t("Fondu en cours")
                : t("Veille")}
            <Show
              when={props.timer.phase !== "idle"}
              fallback={
                <span id={details} class="sr-only">
                  {props.timer.error}
                </span>
              }
            >
              <span
                id={details}
                class="home-sleep-countdown"
                aria-label={
                  props.timer.phase === "fading" ? t("Fondu en cours") : t("Temps restant")
                }
              >
                {formatSleepRemaining(props.timer.remainingMs)}
              </span>
            </Show>
          </Button>
        </Show>
      </Show>
      <Show when={open()}>
        <SleepTimerDialog timer={props.timer} onClose={() => setOpen(false)} />
      </Show>
    </>
  );
}
function SleepTimerDialog(props: { timer: SleepTimerView; onClose: () => void }) {
  const heading = createUniqueId(),
    input = createUniqueId(),
    [minutes, setMinutes] = createSignal("");
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  const start = (value: string) => {
    if (props.timer.onStart(value)) props.onClose();
  };
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog home-sleep-dialog"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <h2 id={heading}>{t("Minuterie de veille")}</h2>
        <p>
          {t("À la fin du délai, la lecture s’atténue pendant 10 secondes puis se met en pause.")}
        </p>
        <Show when={props.timer.phase !== "idle"}>
          <p role="status">
            {props.timer.phase === "fading" ? t("Fondu en cours") : t("Temps restant")} ·{" "}
            {formatSleepRemaining(props.timer.remainingMs)}
          </p>
        </Show>
        <div class="home-sleep-presets">
          <For each={[15, 30, 45, 60, 120]}>
            {(value) => (
              <Button
                class="quiet"
                disabled={!!props.timer.unavailable}
                onClick={() => start(String(value))}
              >
                {value < 60 ? t("{0} min", value) : t("{0} h", value / 60)}
              </Button>
            )}
          </For>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            start(minutes());
          }}
        >
          <label for={input}>{t("Durée personnalisée (min)")}</label>
          <div class="home-sleep-custom">
            <input
              id={input}
              type="text"
              inputmode="numeric"
              pattern="[0-9]+"
              autocomplete="off"
              maxlength={8}
              value={minutes()}
              disabled={!!props.timer.unavailable}
              onInput={(event) => {
                const value = event.currentTarget.value;
                if (/^[0-9]*$/.test(value)) setMinutes(value);
                else event.currentTarget.value = minutes();
              }}
            />
            <Button
              type="submit"
              disabled={
                !!props.timer.unavailable || !/^[0-9]+$/.test(minutes()) || Number(minutes()) === 0
              }
            >
              {t("Démarrer")}
            </Button>
          </div>
        </form>
        <Show when={props.timer.unavailable}>
          <p class="muted">{props.timer.unavailable}</p>
        </Show>
        <Show when={props.timer.error}>
          <Feedback error message={props.timer.error} />
        </Show>
        <div class="confirmation-actions">
          <Show when={props.timer.phase !== "idle" || props.timer.error}>
            <Button class="quiet" onClick={props.timer.onCancel}>
              {props.timer.phase === "idle" ? t("Effacer le message") : t("Annuler la minuterie")}
            </Button>
          </Show>
          <Button class="quiet" onClick={props.onClose}>
            {t("Fermer")}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
