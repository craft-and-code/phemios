import { For, Show } from "solid-js";
import { locale, t } from "../../i18n";
import type { Concert } from "../../concerts/directory";
import type { ConcertSource } from "../../concerts/nearby";
import { ActionButton } from "../ActionButton";
import { Feedback } from "../Feedback";
import { Icon } from "../Icon";

interface ConcertColumn {
  provider: ConcertSource;
  events: () => readonly Concert[];
  error: () => string;
  loading: () => boolean;
  refresh: () => void;
}

export function ConcertColumns(props: { sources: readonly ConcertColumn[] }) {
  return (
    <div class="home-concert-columns">
      <For each={props.sources}>
        {(source) => (
          <section class="home-concert-source" aria-label={source.provider}>
            <div class="home-concert-source-heading">
              <h3>{source.provider}</h3>
              <ActionButton
                type="button"
                icon="refresh"
                busy={source.loading()}
                onClick={source.refresh}
              >
                {t("Actualiser")}
              </ActionButton>
            </div>
            <Feedback error persistent message={source.error()} />
            <Show
              when={source.events().length}
              fallback={
                <Show when={!source.loading() && !source.error()}>
                  <p class="home-empty">{t("Aucun concert à proximité.")}</p>
                </Show>
              }
            >
              <ul class="home-concert-events">
                <For each={source.events()}>
                  {(event) => (
                    <li>
                      <time dateTime={event.date ?? undefined}>
                        {event.date
                          ? formatConcertDate(event.date, locale())
                          : t("Date à confirmer")}
                      </time>
                      <div>
                        <Show when={event.url} fallback={<strong>{event.title}</strong>}>
                          {(url) => (
                            <a
                              href={url()}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="home-concert-event-link"
                            >
                              {event.title} <Icon name="external" />
                            </a>
                          )}
                        </Show>
                        <Show when={event.venue || event.city}>
                          <small>{[event.venue, event.city].filter(Boolean).join(" · ")}</small>
                        </Show>
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={source.provider === "JamBase" && source.events().length}>
              <small class="home-concert-attribution">
                <a
                  href="https://www.jambase.com/"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                >
                  Powered by JamBase
                </a>
              </small>
            </Show>
          </section>
        )}
      </For>
    </div>
  );
}

function formatConcertDate(date: string, language: string): string {
  const when = new Date(date + "T00:00:00Z");
  return Number.isNaN(when.getTime())
    ? t("Date à confirmer")
    : new Intl.DateTimeFormat(language, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(when);
}
