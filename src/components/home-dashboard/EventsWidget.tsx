import { For, Show } from "solid-js";
import { Icon } from "../Icon";
import { Button } from "../../../packages/ui/Button";
import { t, locale } from "../../i18n";
import type { HomeDashboardProps } from "./types";
/** Passive event presentation never follows event attachments, descriptions or conference URLs. */
export function EventsWidget(props: { host: HomeDashboardProps }) {
  const date = (ms: number, allDay: boolean) =>
    new Intl.DateTimeFormat(locale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(allDay ? {} : { hour: "2-digit", minute: "2-digit" }),
    }).format(ms);
  return (
    <div class="home-events">
      <div class="home-event-actions">
        <p>{t("Vos prochains évènements · 31 jours")}</p>
        <Button
          class="quiet"
          icon={<Icon name="settings" />}
          disabled={!props.host.onCalendarConfigure}
          onClick={() => props.host.onCalendarConfigure?.()}
        >
          {t("Calendriers")}
        </Button>
      </div>
      <Show when={props.host.calendarError}>
        <p role="status" class="notice">
          {props.host.calendarError}
        </p>
      </Show>
      <Show when={props.host.calendarBusy}>
        <p role="status">{t("Lecture des calendriers…")}</p>
      </Show>
      <Show when={props.host.calendarPartial}>
        <p class="muted">{t("Aperçu partiel : limite d’occurrences atteinte.")}</p>
      </Show>
      <Show
        when={props.host.calendarEvents?.length}
        fallback={
          <p class="muted">
            {props.host.calendarConfigured
              ? t("Aucun évènement dans les 31 prochains jours.")
              : t("Ajoutez un abonnement ICS Apple/iCloud, Google Agenda ou Outlook.")}
          </p>
        }
      >
        <ol class="home-events-list">
          <For each={props.host.calendarEvents}>
            {(event) => (
              <li>
                <div>
                  <strong>{event.title}</strong>
                  <small>
                    {event.calendar}
                    {event.location ? ` · ${event.location}` : ""}
                  </small>
                </div>
                <time dateTime={new Date(event.start).toISOString()}>
                  {date(event.start, event.allDay)}
                  <Show when={event.allDay}> · {t("Toute la journée")}</Show>
                </time>
              </li>
            )}
          </For>
        </ol>
      </Show>
    </div>
  );
}
