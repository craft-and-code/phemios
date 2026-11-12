import {
  createMemo,
  createEffect,
  createSignal,
  createUniqueId,
  onMount,
  onCleanup,
  Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { Button } from "../../../packages/ui/Button";
import { AlarmList } from "./AlarmList";
import { locale, t } from "../../i18n";
import type { HomeDashboardProps } from "./types";
type AlarmHost = Pick<
  HomeDashboardProps,
  "identity" | "alarms" | "onAlarmCreate" | "onAlarmEdit" | "sleepTimer"
>;
/** Compact status summarizes saved alarms; the full retained list stays available without another scheduler. */
export function AlarmScheduleStatus(props: { host: AlarmHost }) {
  const [open, setOpen] = createSignal(false);
  const summary = createUniqueId();
  const count = () => props.host.alarms?.items.length ?? 0;
  const scheduled = createMemo(() => {
    const alarm = count() === 1 ? props.host.alarms?.items[0] : undefined;
    return alarm && ["arming", "scheduled", "starting"].includes(alarm.status) ? alarm : undefined;
  });
  createEffect(() => {
    void props.host.identity;
    setOpen(false);
  });
  return (
    <>
      <Show when={count() || props.host.alarms?.error}>
        <Button
          class="quiet home-schedule-status"
          aria-label={t("Gérer les réveils")}
          aria-describedby={scheduled() ? `${summary} ${summary}-time` : summary}
          title={scheduled()?.name || scheduled()?.selection.title || t("Réveils et minuteurs")}
          aria-haspopup="dialog"
          aria-expanded={open()}
          onClick={() => setOpen(true)}
        >
          <span id={summary}>
            {count() === 1
              ? t("1 réveil")
              : count() > 1
                ? t("{0} réveils", count())
                : t("Réveils et minuteurs")}
          </span>
          <Show when={scheduled()}>
            {(alarm) => (
              <time id={`${summary}-time`} dateTime={new Date(alarm().at).toISOString()}>
                {new Intl.DateTimeFormat(locale(), {
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(alarm().at)}
              </time>
            )}
          </Show>
        </Button>
      </Show>
      <Show when={open()}>
        <AlarmManager host={props.host} onClose={() => setOpen(false)} />
      </Show>
    </>
  );
}
function AlarmManager(props: { host: AlarmHost; onClose: () => void }) {
  const heading = createUniqueId();
  let dialog!: HTMLDialogElement;
  let dismiss!: HTMLButtonElement;
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog home-alarm-dialog home-alarm-manager"
        aria-labelledby={heading}
        onFocus={(event) => {
          if (event.target === dialog) dismiss.focus({ preventScroll: true });
        }}
        onCancel={(event) => {
          event.preventDefault();
          props.onClose();
        }}
      >
        <h2 id={heading}>{t("Réveils et minuteurs")}</h2>
        <AlarmList
          host={{
            get alarms() {
              return props.host.alarms;
            },
            get sleepTimer() {
              return props.host.sleepTimer;
            },
            get onAlarmEdit() {
              return props.host.onAlarmEdit;
            },
            onAlarmCreate: () => {
              props.onClose();
              props.host.onAlarmCreate?.();
            },
          }}
        />
        <div class="confirmation-actions">
          <Button
            ref={(element) => {
              dismiss = element;
            }}
            class="quiet"
            onClick={props.onClose}
          >
            {t("Fermer")}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
