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
/** Compact status summarizes pending alarms; the full retained list stays available without another scheduler. */
export function AlarmScheduleStatus(props: { host: HomeDashboardProps }) {
  const [open, setOpen] = createSignal(false);
  const pending = createMemo(() =>
    (props.host.alarms?.items ?? [])
      .filter((item) => ["arming", "scheduled", "starting"].includes(item.status))
      .sort((a, b) => a.at - b.at),
  );
  createEffect(() => {
    void props.host.identity;
    setOpen(false);
  });
  return (
    <>
      <Show when={props.host.alarms?.items.length || props.host.alarms?.error}>
        <Button
          class="quiet home-schedule-status"
          aria-label={t("Gérer les réveils")}
          title={pending()[0]?.selection.title || t("Réveils et minuteurs")}
          aria-haspopup="dialog"
          aria-expanded={open()}
          onClick={() => setOpen(true)}
        >
          <Show when={pending()[0]} fallback={t("Réveils et minuteurs")}>
            {(next) => (
              <>
                {pending().length === 1 ? t("Réveil") : t("{0} réveils", pending().length)}
                <time dateTime={new Date(next().at).toISOString()}>
                  {new Intl.DateTimeFormat(locale(), {
                    dateStyle: "short",
                    timeStyle: "short",
                  }).format(next().at)}
                </time>
              </>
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
function AlarmManager(props: { host: HomeDashboardProps; onClose: () => void }) {
  const heading = createUniqueId();
  let dialog!: HTMLDialogElement;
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
        <h2 id={heading}>{t("Réveils et minuteurs")}</h2>
        <AlarmList
          host={{
            get alarms() {
              return props.host.alarms;
            },
            get sleepTimer() {
              return props.host.sleepTimer;
            },
            onAlarmCreate: () => {
              props.onClose();
              props.host.onAlarmCreate?.();
            },
          }}
        />
        <div class="confirmation-actions">
          <Button class="quiet" onClick={props.onClose}>
            {t("Fermer")}
          </Button>
        </div>
      </dialog>
    </Portal>
  );
}
