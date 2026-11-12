import { For, Show } from "solid-js";
import { locale, t } from "../../i18n";
import { createHomeTime } from "./time";
import { HomeCalendar } from "./HomeCalendar";
/** Local clock decoration has no account/network dependency and suspends its timer while hidden. */
export function HomeClock(props: {
  now?: number | undefined;
  holidayCountry?: string | undefined;
}) {
  const now = createHomeTime(() => props.now);
  const date = () => new Date(now()),
    valid = () => Number.isFinite(date().getTime());
  const time = () =>
    new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit" }).format(date());
  const day = () =>
    new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(
      date(),
    );
  return (
    <Show when={valid()} fallback={<p class="home-empty">{t("Heure indisponible.")}</p>}>
      <div class="home-clock-and-calendar">
        <div class="home-clock">
          <svg class="home-clock-face" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="54" class="home-clock-ring" />
            <For each={Array.from({ length: 12 }, (_, i) => i)}>
              {(hour) => (
                <line
                  x1="60"
                  y1="10"
                  x2="60"
                  y2={hour % 3 === 0 ? "18" : "14"}
                  transform={`rotate(${hour * 30} 60 60)`}
                  class="home-clock-mark"
                />
              )}
            </For>
            <line
              x1="60"
              y1="64"
              x2="60"
              y2="33"
              transform={`rotate(${(date().getHours() % 12) * 30 + date().getMinutes() / 2} 60 60)`}
              class="home-clock-hour"
            />
            <line
              x1="60"
              y1="67"
              x2="60"
              y2="20"
              transform={`rotate(${date().getMinutes() * 6 + date().getSeconds() / 10} 60 60)`}
              class="home-clock-minute"
            />
            <line
              x1="60"
              y1="70"
              x2="60"
              y2="16"
              transform={`rotate(${date().getSeconds() * 6} 60 60)`}
              class="home-clock-second"
            />
            <circle cx="60" cy="60" r="3" class="home-clock-pivot" />
          </svg>
          <div>
            <time dateTime={date().toISOString()} class="home-clock-time">
              {time()}
            </time>
            <p>{day()}</p>
          </div>
        </div>
        <HomeCalendar now={now()} holidayCountry={props.holidayCountry} />
      </div>
    </Show>
  );
}
