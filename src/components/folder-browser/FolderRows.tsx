import { t } from "../../i18n";
import { createSignal, For, Show, onCleanup } from "solid-js";
import { IconButton } from "../../../packages/ui/IconButton";
import { Icon } from "../Icon";
import { entryIcon, entryKindLabel, sizeLabel, type FolderEntry } from "./model";
export function FolderRows(props: {
  entries: readonly FolderEntry[];
  selected: readonly string[];
  grid: boolean;
  busy: boolean;
  multiple: boolean;
  choose: (entry: FolderEntry, shift: boolean, toggle: boolean) => void;
  open: (entry: FolderEntry) => void;
  all: () => void;
  up: () => void;
  canPlay: (entry: FolderEntry) => boolean;
  canDownload: (entry: FolderEntry) => boolean;
  play: (entry: FolderEntry) => void;
  download: (entry: FolderEntry) => void;
}) {
  const [active, setActive] = createSignal<string>();
  const refs = new Map<string, HTMLDivElement>();
  function key(event: KeyboardEvent, entry: FolderEntry) {
    const at = props.entries.findIndex((e) => e.id === entry.id);
    let next: number | undefined;
    if (event.key === "ArrowDown" || event.key === "ArrowRight")
      next = Math.min(props.entries.length - 1, at + 1);
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = Math.max(0, at - 1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = props.entries.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      const row = props.entries[next];
      if (row) {
        setActive(row.id);
        refs.get(row.id)?.focus();
        props.choose(row, event.shiftKey, event.ctrlKey || event.metaKey);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      props.open(entry);
    }
    if (event.key === " ") {
      event.preventDefault();
      props.choose(entry, event.shiftKey, true);
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      props.all();
    }
    if (event.key === "Backspace") {
      event.preventDefault();
      props.up();
    }
  }
  return (
    <div
      class="folder-browser-rows"
      classList={{ "folder-browser-grid": props.grid }}
      role="listbox"
      aria-label="Contenu du dossier"
      aria-multiselectable="true"
      aria-busy={props.busy}
    >
      <For each={props.entries}>
        {(entry, i) => {
          onCleanup(() => refs.delete(entry.id));
          return (
            <div
              ref={(el) => refs.set(entry.id, el)}
              role="option"
              aria-selected={props.selected.includes(entry.id)}
              aria-disabled={props.busy}
              tabIndex={
                active() === entry.id ||
                (!props.entries.some((e) => e.id === active()) && i() === 0)
                  ? 0
                  : -1
              }
              class="folder-browser-row"
              classList={{
                "is-selected": props.selected.includes(entry.id),
                "is-hidden": entry.hidden === true,
                "is-unreadable": entry.readable === false,
              }}
              title={
                entry.readable === false
                  ? "Accès refusé"
                  : entry.kind === "link"
                    ? "Lien symbolique : résolution réservée à l’hôte"
                    : entry.name
              }
              draggable={!props.busy && entry.readable !== false && entry.kind !== "link"}
              onDragStart={(event) => {
                const values = props.selected.includes(entry.id)
                  ? props.entries.filter((e) => props.selected.includes(e.id))
                  : [entry];
                if (
                  values.length > 200 ||
                  values.some((e) => e.readable === false || e.kind === "link")
                ) {
                  event.preventDefault();
                  return;
                }
                event.dataTransfer?.setData(
                  "application/x-phemios-library-entries",
                  JSON.stringify(values.map((e) => ({ rootId: e.rootId, id: e.id }))),
                );
                if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
              }}
              onFocus={() => setActive(entry.id)}
              onClick={(event) => {
                if (props.busy) return;
                if (
                  entry.kind === "directory" &&
                  !props.multiple &&
                  !event.shiftKey &&
                  !event.metaKey &&
                  !event.ctrlKey
                ) {
                  if (entry.readable === false) props.choose(entry, false, false);
                  props.open(entry);
                } else props.choose(entry, event.shiftKey, event.metaKey || event.ctrlKey);
              }}
              onDblClick={() => {
                if (!props.busy && (entry.kind !== "directory" || props.multiple))
                  props.open(entry);
              }}
              onKeyDown={(event) => {
                if (!props.busy) key(event, entry);
              }}
            >
              <span class="folder-browser-selection" aria-hidden="true">
                <Show when={props.selected.includes(entry.id) && entry.readable !== false}>
                  <Icon name="check" />
                </Show>
              </span>
              <span class="folder-browser-file-icon">
                <Show when={entry.readable === false}>
                  <span class="folder-browser-entry-lock">
                    <Icon name="lock" />
                  </span>
                </Show>
                <Icon name={entryIcon(entry.kind)} />
              </span>
              <span class="folder-browser-entry-name" title={entry.name}>
                {entry.name}
              </span>
              <span class="folder-browser-entry-kind">{entryKindLabel(entry.kind)}</span>
              <span class="folder-browser-entry-size">
                {entry.kind === "directory" ? "—" : sizeLabel(entry.size)}
              </span>
              <time>
                {entry.modified === undefined
                  ? "—"
                  : new Intl.DateTimeFormat("fr", { dateStyle: "short" }).format(entry.modified)}
              </time>
              <div
                class="folder-browser-row-actions"
                onClick={(e) => e.stopPropagation()}
                onDblClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <Show when={entry.kind !== "directory" && entry.kind !== "link"}>
                  <IconButton
                    class="folder-browser-row-download"
                    label={t("Télécharger {0}", entry.name)}
                    disabled={!props.canDownload(entry)}
                    icon={<Icon name="download" />}
                    onClick={() => props.download(entry)}
                  />
                </Show>
                <Show when={entry.kind === "audio"}>
                  <IconButton
                    class="folder-browser-row-play"
                    label={t("Lire {0}", entry.name)}
                    disabled={!props.canPlay(entry)}
                    icon={<Icon name="play" />}
                    onClick={() => props.play(entry)}
                  />
                </Show>
              </div>
            </div>
          );
        }}
      </For>
    </div>
  );
}
