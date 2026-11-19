import { Index, Show } from "solid-js";
import { t } from "../../i18n";
import type { HomeListeningDay } from "./types";
/** Chart scaling is presentation-only; unknown days remain hatched instead of acquiring a zero. */
export function WeeklyChart(props: { days: readonly HomeListeningDay[] }) {
  const maximum = () =>
    Math.max(
      1,
      ...props.days.map((day) =>
        Number.isFinite(day.amount) && day.amount !== undefined ? Math.max(0, day.amount) : 0,
      ),
    );
  return (
    <Show
      when={props.days.length}
      fallback={<p class="home-empty">{t("Historique d’écoute indisponible.")}</p>}
    >
      <div class="home-weekly-chart" role="list" aria-label={t("Écoute des sept derniers jours")}>
        <Index each={props.days}>
          {(day) => {
            const known = () => Number.isFinite(day().amount) && (day().amount ?? -1) >= 0;
            const label = () =>
              `${day().label} · ${known() ? (day().valueLabel ?? t("Durée connue")) : t("Durée inconnue")}`;
            return (
              <div class="home-chart-day" role="listitem" aria-label={label()} title={label()}>
                <span class="home-chart-value">{known() ? day().valueLabel : "—"}</span>
                <div class="home-chart-track">
                  <span
                    class="home-chart-bar"
                    classList={{ "home-chart-unknown": !known() }}
                    style={{
                      height: known()
                        ? `${Math.max(0, (day().amount! / maximum()) * 100)}%`
                        : "100%",
                    }}
                  />
                </div>
                <span class="home-chart-label">{day().label}</span>
              </div>
            );
          }}
        </Index>
      </div>
    </Show>
  );
}
