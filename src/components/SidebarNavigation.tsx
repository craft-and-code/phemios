import { createMemo, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { collectionMenuHref, isCollectionMenuId } from "../navigation/collection-menu";
import type { menuItem } from "../navigation/menu-preferences";

type Entry = ReturnType<typeof menuItem>;
const foldedKey = "phemios.navigation.folded.v1";

function readFolded(storage: Pick<Storage, "getItem">): string[] {
  try {
    const raw = storage.getItem(foldedKey);
    if (!raw || raw.length > 8192) return [];
    const values: unknown = JSON.parse(raw);
    return Array.isArray(values) ? values.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Display the actual configured order, including custom headings and ungrouped links. */
export function SidebarNavigation(props: {
  items: readonly Entry[];
  current?: string | undefined;
  storage?: Pick<Storage, "getItem" | "setItem">;
}) {
  const store = () => props.storage ?? localStorage;
  const [folded, setFolded] = createSignal(readFolded(store()));
  const groups = createMemo(() => {
    const groups: { heading?: Entry; entries: Entry[] }[] = [{ entries: [] }];
    for (const item of props.items) {
      if (item.kind === "heading") groups.push({ heading: item, entries: [] });
      else groups.at(-1)!.entries.push(item);
    }
    return groups;
  });
  function remember(id: string, open: boolean) {
    const current = folded();
    if (open === !current.includes(id)) return;
    const next = open ? current.filter((key) => key !== id) : [...current, id];
    setFolded(next);
    try {
      store().setItem(foldedKey, JSON.stringify(next));
    } catch {
      // Keep the in-session choice if storage is unavailable.
    }
  }
  const links = (entries: readonly Entry[]) => (
    <For each={entries}>
      {(item) =>
        item.kind === "separator" ? (
          <div class="nav-spacer" aria-hidden="true" />
        ) : (
          <a
            href={isCollectionMenuId(item.id) ? collectionMenuHref(item.id) : `#/${item.id}`}
            aria-current={props.current === item.id ? "page" : undefined}
          >
            <Icon name={item.symbol} />
            <span>{item.label}</span>
          </a>
        )
      }
    </For>
  );
  return (
    <nav aria-label={t("Navigation principale")}>
      <For each={groups()}>
        {(group) => (
          <Show when={group.heading} fallback={links(group.entries)}>
            {(heading) => (
              <details
                class="nav-group"
                open={!folded().includes(heading().id)}
                onToggle={(event) => remember(heading().id, event.currentTarget.open)}
              >
                <summary class="nav-label">
                  <Icon name="chevron-right" />
                  <span>{heading().label}</span>
                </summary>
                {links(group.entries)}
              </details>
            )}
          </Show>
        )}
      </For>
    </nav>
  );
}
