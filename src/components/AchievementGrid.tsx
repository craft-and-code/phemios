import { For, Show } from "solid-js";
import { Icon } from "./Icon";
import { locale, t } from "../i18n";
import type { Achievement } from "../library/achievements";
/** Locked trophies retain only anonymous presentation; both Home and legacy detail use this grid. */
export function AchievementGrid(props: { items: readonly Achievement[]; compact?: boolean }) {
  return (
    <div class="achievement-grid" classList={{ "achievement-grid-compact": props.compact }}>
      <For each={props.items}>
        {(row) => (
          <article class="achievement-card" classList={{ locked: row.unlocked_at === null }}>
            <Icon name={row.unlocked_at === null ? "lock" : row.icon!} />
            <Show when={row.unlocked_at !== null} fallback={<span>{t("À découvrir")}</span>}>
              <strong>{row.title?.[locale()]}</strong>
              <p>{row.description?.[locale()]}</p>
              <small>
                {new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(
                  (row.unlocked_at ?? 0) * 1000,
                )}
              </small>
            </Show>
          </article>
        )}
      </For>
    </div>
  );
}
