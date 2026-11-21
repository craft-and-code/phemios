import { IconButton } from "../../../packages/ui/IconButton";
import { createMemo, createResource, createSignal, For, Index, Show } from "solid-js";
import { locale, t } from "../../i18n";
import { Icon } from "../Icon";
import { calendarMonth, localCalendarDay } from "./calendar";
import { loadPublicHolidays } from "../../library/public-holidays";

async function readHolidays(key: string) {
  const [country, year] = key.split("/") as [string, string];
  try {
    return { key, dates: await loadPublicHolidays(country, Number(year)) };
  } catch {
    return { key, dates: undefined };
  }
}

/** Read-only civil calendar; navigating months never changes the system date. */
export function HomeCalendar(props: { now: number; holidayCountry?: string | undefined }) {
  const [offset, setOffset] = createSignal(0);
  const day = createMemo(() => localCalendarDay(props.now));
  const month = createMemo(() => calendarMonth(day(), offset()));
  const holidayKey = (year: number | undefined) =>
    props.holidayCountry && year !== undefined ? `${props.holidayCountry}/${year}` : false;
  const displayedKey = createMemo(() => holidayKey(month()?.month.getFullYear()));
  const adjacentKey = createMemo(() => {
    const current = month();
    const days = current?.days;
    const year = current?.month.getFullYear();
    return holidayKey(
      [days?.[0]?.date.getFullYear(), days?.at(-1)?.date.getFullYear()].find(
        (other) => other !== year,
      ),
    );
  });
  const [displayed] = createResource(displayedKey, readHolidays);
  const [adjacent] = createResource(adjacentKey, readHolidays);
  const holiday = (date: string) => {
    const key = holidayKey(Number(date.slice(0, 4)));
    const resource = key === displayedKey() ? displayed : adjacent;
    const result = resource.loading ? undefined : resource();
    return result?.key === key ? result.dates?.get(date) : undefined;
  };
  const holidayName = (date: string) => holiday(date)?.[locale() === "en" ? 1 : 0] || undefined;
  const holidayUnavailable = () => {
    const result = displayed.loading ? undefined : displayed();
    return result !== undefined && result.key === displayedKey() && !result.dates;
  };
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
            <IconButton
              class="icon-button quiet"
              type="button"
              label={t("Mois précédent")}
              disabled={offset() <= -1200}
              onClick={() => setOffset((v) => v - 1)}
              icon={<Icon name="back" />}
            />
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
            <IconButton
              class="icon-button quiet"
              type="button"
              label={t("Mois suivant")}
              disabled={offset() >= 1200}
              onClick={() => setOffset((v) => v + 1)}
              icon={<Icon name="forward" />}
            />
          </header>
          <div class="home-calendar-grid">
            <For each={weekdays()}>{(day) => <span class="home-calendar-weekday">{day}</span>}</For>
            <Index each={value().days}>
              {(day) => (
                <time
                  dateTime={day().key}
                  title={holidayName(day().key)}
                  aria-current={day().today ? "date" : undefined}
                  classList={{
                    "home-calendar-outside": day().outside,
                    "home-calendar-today": day().today,
                  }}
                >
                  {day().day}
                  <Show when={holiday(day().key)}>
                    <span class="home-calendar-holiday" aria-hidden="true" />
                    <Show when={holidayName(day().key)}>
                      {(name) => <span class="sr-only">{` · ${name()}`}</span>}
                    </Show>
                  </Show>
                </time>
              )}
            </Index>
          </div>
          {/* Keep room for a provider failure without moving the widgets below the calendar. */}
          <Show when={props.holidayCountry !== "FR" || holidayUnavailable()}>
            <p
              class="home-calendar-settings"
              classList={{
                "home-calendar-settings-reserved": !!props.holidayCountry && !holidayUnavailable(),
              }}
            >
              <Show when={props.holidayCountry}>
                {t("Calendrier des jours fériés indisponible pour ce pays.")}{" "}
              </Show>
              <a class="metadata-link" href="#/settings/language">
                {t("Pays du calendrier")}
              </a>
            </p>
          </Show>
        </section>
      )}
    </Show>
  );
}
