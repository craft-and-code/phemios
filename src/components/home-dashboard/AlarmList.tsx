import { Feedback } from "../Feedback";
import { IconButton } from "../../../packages/ui/IconButton";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { Button } from "../../../packages/ui/Button";
import { Icon } from "../Icon";
import { locale, t } from "../../i18n";
import { formatSleepRemaining } from "./SleepTimerControl";
import type { HomeDashboardProps } from "./types";
export const alarmStatusLabels = {
  arming: "Activation système…",
  scheduled: "Programmé",
  starting: "Démarrage…",
  started: "Déclenché",
  missed: "Manqué",
  failed: "Échec",
} as const;
/** Alarm history and active sleep timer share one scrollable management surface. */
export function AlarmList(props: {
  host: Pick<HomeDashboardProps, "alarms" | "sleepTimer" | "onAlarmCreate" | "onAlarmEdit">;
}) {
  const [deleteId, setDeleteId] = createSignal<string>();
  const [removing, setRemoving] = createSignal(false);
  let addButton!: HTMLButtonElement;

  async function remove(id: string, button: HTMLButtonElement) {
    if (deleteId() !== id || removing() || !props.host.alarms?.available) return;
    setRemoving(true);
    try {
      if (await props.host.alarms.onRemove(id)) {
        setDeleteId(undefined);
        if (!button.isConnected && document.activeElement === document.body) addButton.focus();
      }
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div class="home-alarms">
      <p class="muted">
        {t(
          "Sur cet ordinateur · gardez Phémios ouvert, ou activez le lancement système macOS. Un réveil expiré est signalé sans démarrer une lecture tardive.",
        )}
      </p>
      <Button
        ref={(element) => {
          addButton = element;
        }}
        icon={<Icon name="alarm" />}
        onClick={props.host.onAlarmCreate}
        disabled={!props.host.alarms?.available}
      >
        {t("Ajouter un réveil")}
      </Button>
      <Show when={props.host.alarms?.error}>
        <Feedback error message={props.host.alarms?.error ?? ""} />
      </Show>
      <Show when={props.host.sleepTimer?.error}>
        <Feedback error message={props.host.sleepTimer?.error ?? ""} />
      </Show>
      <ul class="home-alarm-list">
        <Show when={props.host.sleepTimer && props.host.sleepTimer.phase !== "idle"}>
          <li class="home-alarm-row">
            <Icon name="sleep" />
            <div class="home-alarm-row-content">
              <strong>{t("Minuterie de veille")}</strong>
              <small>
                {props.host.sleepTimer?.phase === "fading"
                  ? t("Fondu en cours")
                  : t("Temps restant")}{" "}
                · {formatSleepRemaining(props.host.sleepTimer?.remainingMs ?? 0)}
              </small>
            </div>
            <IconButton
              type="button"
              class="icon-button quiet"
              label={t("Annuler la minuterie")}
              onClick={() => props.host.sleepTimer?.onCancel()}
              icon={<Icon name="trash" />}
            />
          </li>
        </Show>
        <For each={props.host.alarms?.items.map((row) => row.id) ?? []}>
          {(id) => {
            const current = createMemo(() => props.host.alarms?.items.find((row) => row.id === id));
            const confirmation = createUniqueId();
            const confirming = () => deleteId() === id;
            let trash!: HTMLButtonElement;
            function cancel() {
              if (removing()) return;
              setDeleteId(undefined);
              trash.focus();
            }
            return (
              <Show when={current()}>
                {(item) => (
                  <li>
                    <div class="home-alarm-row">
                      <Icon name="alarm" />
                      <div class="home-alarm-row-content">
                        <strong>{item().name || item().selection.title}</strong>
                        <Show when={item().name}>
                          <small>{item().selection.title}</small>
                        </Show>
                        <time dateTime={new Date(item().at).toISOString()}>
                          {new Intl.DateTimeFormat(locale(), {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(item().at)}
                        </time>
                        <small>
                          {t(alarmStatusLabels[item().status])} ·{" "}
                          {item().os ? t("Lancement système") : t("Phémios ouvert")}
                          <Show when={item().repeat}>
                            {(repeat) => (
                              <>
                                {" "}
                                ·{" "}
                                {repeat()
                                  .weekdays.slice()
                                  .sort((a, b) => (a || 7) - (b || 7))
                                  .map((day) =>
                                    new Intl.DateTimeFormat(locale(), {
                                      weekday: "short",
                                      timeZone: "UTC",
                                    }).format(Date.UTC(2026, 0, 4 + day)),
                                  )
                                  .join(", ")}
                              </>
                            )}
                          </Show>
                          <Show when={item().message}> · {item().message}</Show>
                        </small>
                      </div>
                      <div class="home-alarm-row-actions">
                        <Show when={item().status === "scheduled" && props.host.onAlarmEdit}>
                          <IconButton
                            type="button"
                            class="icon-button quiet"
                            label={t(
                              "Modifier le réveil {0}",
                              item().name || item().selection.title,
                            )}
                            title={t("Modifier le réveil")}
                            disabled={!props.host.alarms?.available}
                            onClick={() => props.host.onAlarmEdit?.(item())}
                            icon={<Icon name="edit" />}
                          />
                        </Show>
                        <IconButton
                          ref={(element) => {
                            trash = element;
                          }}
                          type="button"
                          class="icon-button quiet"
                          label={t(
                            "Supprimer le réveil {0}",
                            item().name || item().selection.title,
                          )}
                          aria-expanded={confirming()}
                          aria-controls={confirming() ? confirmation : undefined}
                          disabled={!props.host.alarms?.available || removing()}
                          onClick={() => (confirming() ? cancel() : setDeleteId(id))}
                          icon={<Icon name="trash" />}
                        />
                      </div>
                    </div>
                    <Show when={confirming()}>
                      <div
                        id={confirmation}
                        class="home-alarm-confirmation"
                        onKeyDown={(event) => {
                          if (event.key !== "Escape") return;
                          event.preventDefault();
                          cancel();
                        }}
                      >
                        <p id={`${confirmation}-question`}>
                          {t(
                            "Supprimer le réveil « {0} » ?",
                            item().name || item().selection.title,
                          )}
                        </p>
                        <div class="confirmation-actions">
                          <Button
                            ref={(element) => {
                              queueMicrotask(() => element.focus());
                            }}
                            class="quiet"
                            aria-describedby={`${confirmation}-question`}
                            aria-disabled={removing() || undefined}
                            onClick={cancel}
                          >
                            {t("Annuler")}
                          </Button>
                          <Button
                            tone="danger"
                            aria-describedby={`${confirmation}-question`}
                            aria-disabled={removing() || !props.host.alarms?.available || undefined}
                            aria-busy={removing() || undefined}
                            onClick={(event) => void remove(id, event.currentTarget)}
                          >
                            {t("Supprimer")}
                          </Button>
                        </div>
                      </div>
                    </Show>
                  </li>
                )}
              </Show>
            );
          }}
        </For>
      </ul>
      <Show
        when={
          !props.host.alarms?.items.length &&
          (!props.host.sleepTimer || props.host.sleepTimer.phase === "idle")
        }
      >
        <p class="home-empty">{t("Aucun réveil ni minuteur actif.")}</p>
      </Show>
    </div>
  );
}
