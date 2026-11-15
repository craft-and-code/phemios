import { createEffect, For, onCleanup, onMount } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** Activate tabs from the keyboard while keeping focus visible within the strip. */
export function SettingsTabs(props: {
  items: readonly { icon: string; id: string; label: string }[];
  active: string;
  onActivate: (id: string) => void;
  panelId: string;
}) {
  let tabList: HTMLDivElement | undefined;
  onMount(() => {
    const frame = requestAnimationFrame(() => {
      tabList
        ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
        ?.focus({ preventScroll: true });
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  createEffect(() => {
    const id = props.active;
    const row = tabList;
    const selected = row?.querySelector(`#settings-tab-${CSS.escape(id)}`);
    if (!row || !selected) return;
    const reveal = () => {
      const viewport = row.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      row.scrollLeft +=
        Math.min(0, item.left - viewport.left) + Math.max(0, item.right - viewport.right);
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    observer.observe(selected);
    reveal();
    onCleanup(() => observer.disconnect());
  });
  return (
    <div
      ref={(element) => {
        tabList = element;
      }}
      class="settings-tabs"
      role="tablist"
      aria-orientation="horizontal"
      aria-label={t("Paramètres")}
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const ids = props.items.map((item) => item.id),
          index = ids.indexOf(props.active);
        const next =
          event.key === "ArrowRight"
            ? (index + 1) % ids.length
            : event.key === "ArrowLeft"
              ? (index + ids.length - 1) % ids.length
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? ids.length - 1
                  : undefined;
        const id = next === undefined ? undefined : ids[next];
        if (id === undefined || next === undefined) return;
        event.preventDefault();
        if (id !== props.active) props.onActivate(id);
        event.currentTarget
          .querySelectorAll<HTMLButtonElement>("[role=tab]")
          [next]?.focus({ preventScroll: true });
      }}
    >
      <For each={props.items}>
        {(item) => (
          <button
            type="button"
            role="tab"
            id={`settings-tab-${item.id}`}
            aria-selected={props.active === item.id}
            aria-controls={props.panelId}
            tabindex={props.active === item.id ? 0 : -1}
            onClick={() => {
              if (item.id !== props.active) props.onActivate(item.id);
            }}
          >
            <Icon name={item.icon} />
            {t(item.label)}
          </button>
        )}
      </For>
    </div>
  );
}
