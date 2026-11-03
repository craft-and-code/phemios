import { createMemo, createSignal, For, Show } from "solid-js";
import { locale, t } from "../../i18n";
import { Icon } from "../Icon";
import { calendarMonth, localCalendarDay } from "./calendar";
/** Read-only civil calendar; navigating months never changes the system date. */
export function HomeCalendar(props: { now: number }) {
  const [offset, setOffset] = createSignal(0);
  const day = createMemo(() => localCalendarDay(props.now));
  const month = createMemo(() => calendarMonth(day(), offset()));
  const label = () =>
    new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" }).format(month()!.month);
  const weekdays = () =>
    Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(locale(), { weekday: "short" }).format(new Date(2026, 10, 2 + i, 12)),
    );
  return (
    <Show when={month()}>
      {(value) => (
        <section class="home-calendar" aria-label={t("Calendrier")}>
          <header>
            <button
              class="icon-button quiet"
              type="button"
              aria-label={t("Mois précédent")}
              disabled={offset() <= -1200}
              onClick={() => setOffset((v) => v - 1)}
            >
              <Icon name="back" />
            </button>
            <button
              class="home-calendar-month"
              type="button"
              title={t("Revenir au mois actuel")}
              onClick={() => setOffset(0)}
            >
              {label()}
            </button>
            <button
              class="home-calendar-today-action quiet"
              type="button"
              disabled={offset() === 0}
              onClick={() => setOffset(0)}
            >
              {t("Aujourd’hui")}
            </button>
            <button
              class="icon-button quiet"
              type="button"
              aria-label={t("Mois suivant")}
              disabled={offset() >= 1200}
              onClick={() => setOffset((v) => v + 1)}
            >
              <Icon name="forward" />
            </button>
          </header>
          <div class="home-calendar-grid">
            <For each={weekdays()}>{(day) => <span class="home-calendar-weekday">{day}</span>}</For>
            <For each={value().days}>
              {(day) => (
                <time
                  dateTime={day.key}
                  aria-current={day.today ? "date" : undefined}
                  classList={{
                    "home-calendar-outside": day.outside,
                    "home-calendar-today": day.today,
                  }}
                >
                  {day.day}
                </time>
              )}
            </For>
          </div>
        </section>
      )}
    </Show>
  );
}
