import { For, Show } from "solid-js";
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
  host: Pick<HomeDashboardProps, "alarms" | "sleepTimer" | "onAlarmCreate">;
}) {
  return (
    <div class="home-alarms">
      <p class="muted">
        {t(
          "Sur cet ordinateur · gardez Phémios ouvert, ou activez le lancement système macOS. Un réveil expiré est signalé sans démarrer une lecture tardive.",
        )}
      </p>
      <Button
        icon={<Icon name="alarm" />}
        onClick={props.host.onAlarmCreate}
        disabled={!props.host.alarms?.available}
      >
        {t("Ajouter un réveil")}
      </Button>
      <Show when={props.host.alarms?.error}>
        <p role="alert">{props.host.alarms?.error}</p>
      </Show>
      <Show when={props.host.sleepTimer?.error}>
        <p role="alert">{props.host.sleepTimer?.error}</p>
      </Show>
      <ul class="home-alarm-list">
        <Show when={props.host.sleepTimer && props.host.sleepTimer.phase !== "idle"}>
          <li class="home-alarm-row">
            <Icon name="sleep" />
            <div>
              <strong>{t("Minuterie de veille")}</strong>
              <small>
                {props.host.sleepTimer?.phase === "fading"
                  ? t("Fondu en cours")
                  : t("Temps restant")}{" "}
                · {formatSleepRemaining(props.host.sleepTimer?.remainingMs ?? 0)}
              </small>
            </div>
            <button
              type="button"
              class="icon-button quiet"
              aria-label={t("Annuler la minuterie")}
              onClick={() => props.host.sleepTimer?.onCancel()}
            >
              <Icon name="trash" />
            </button>
          </li>
        </Show>
        <For each={props.host.alarms?.items ?? []}>
          {(item) => (
            <li class="home-alarm-row">
              <Icon name="alarm" />
              <div>
                <strong>{item.selection.title}</strong>
                <time dateTime={new Date(item.at).toISOString()}>
                  {new Intl.DateTimeFormat(locale(), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(item.at)}
                </time>
                <small>
                  {t(alarmStatusLabels[item.status])} ·{" "}
                  {item.os ? t("Lancement système") : t("Phémios ouvert")}
                  <Show when={item.message}> · {item.message}</Show>
                </small>
              </div>
              <button
                type="button"
                class="icon-button quiet"
                aria-label={t("Supprimer le réveil {0}", item.selection.title)}
                disabled={!props.host.alarms?.available}
                onClick={() => props.host.alarms?.onRemove(item.id)}
              >
                <Icon name="trash" />
              </button>
            </li>
          )}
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
