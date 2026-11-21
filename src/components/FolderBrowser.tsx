import { t } from "../i18n";
import { createEffect, createMemo, createSignal, Show } from "solid-js";
import { Icon } from "./Icon";
import { Button } from "../../packages/ui/Button";
import { FolderActions } from "./folder-browser/FolderActions";
import { FolderFilters } from "./folder-browser/FolderFilters";
import { FolderFooter } from "./folder-browser/FolderFooter";
import { FolderBreadcrumbs } from "./folder-browser/FolderBreadcrumbs";
import { FolderToolbar } from "./folder-browser/FolderToolbar";
import { FolderSidebar } from "./folder-browser/FolderSidebar";
import { FolderRows } from "./folder-browser/FolderRows";
import { FolderContentView } from "./folder-browser/FolderContentView";
import { canPreview, createFolderContent } from "./folder-browser/content-reading";
import { FolderPreview } from "./folder-browser/FolderPreview";
import { createFolderController } from "./folder-browser/controller";
import {
  selectEntries,
  visibleEntries,
  type DirectoryRef,
  type FolderEntry,
  type FolderProvider,
  type FolderRequest,
  type SortKey,
} from "./folder-browser/model";
import "./FolderBrowser.css";
export type {
  DirectoryRef,
  FolderEntry,
  FolderProvider,
  FolderRequest,
} from "./folder-browser/model";
/** A Finder-like presentation surface. All filesystem/catalogue authority stays in the host. */
export function FolderBrowser(props: {
  roots: readonly DirectoryRef[];
  provider: FolderProvider;
  scope: unknown;
  onAction?: (request: FolderRequest) => void;
  actions?: readonly FolderRequest["action"][];
  initialId?: string;
}) {
  const initial = createMemo(
    () => props.roots.find((r) => r.id === props.initialId) ?? props.roots[0],
  );
  const state = createFolderController(
    () => props.provider,
    () => props.scope,
    initial,
  );
  const [query, setQuery] = createSignal(""),
    [hidden, setHidden] = createSignal(false),
    [audio, setAudio] = createSignal(false),
    [grid, setGrid] = createSignal(false),
    [multiple, setMultiple] = createSignal(false),
    [preview, setPreview] = createSignal(true);
  const [sort, setSort] = createSignal<SortKey>("name"),
    [reverse, setReverse] = createSignal(false),
    [selected, setSelected] = createSignal<string[]>([]),
    [favorites, setFavorites] = createSignal<DirectoryRef[]>([]);
  const [full, setFull] = createSignal<FolderEntry>();
  let surface!: HTMLElement;
  let returnFocus: HTMLElement | undefined;
  const expandFile = (entry: FolderEntry | undefined) => {
    if (!entry) return;
    returnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    setFull(entry);
  };
  const closeFile = () => {
    setFull(undefined);
    queueMicrotask(() =>
      (returnFocus?.isConnected ? returnFocus : surface)?.focus({ preventScroll: true }),
    );
  };
  let anchor: string | undefined;
  const visible = createMemo(() =>
    visibleEntries(state.page()?.entries ?? [], query(), hidden(), audio(), sort(), reverse()),
  );
  const selectedIds = createMemo(() => new Set(selected()));
  const selection = createMemo(() => visible().filter((e) => selectedIds().has(e.id)));
  // Switching to or from the full view keeps the same admitted entry when possible.
  const previewEntry = createMemo(
    () => full() ?? (preview() && selection().length === 1 ? selection()[0] : undefined),
  );
  const reading = createFolderContent(
    previewEntry,
    () => props.provider,
    () => props.scope,
    state.refreshVersion,
  );
  const locationKey = createMemo(() =>
    JSON.stringify([state.page()?.location.rootId, state.page()?.location.id]),
  );
  createEffect(() => {
    locationKey();
    setFull(undefined);
    setSelected([]);
    anchor = undefined;
  });
  createEffect(() => {
    const allowed = new Set(visible().map((e) => e.id));
    setSelected((values) => values.filter((id) => allowed.has(id)));
  });
  createEffect(() => {
    void props.scope;
    void props.provider;
    setFull(undefined);
    setFavorites([]);
    setQuery("");
  });
  function choose(entry: FolderEntry, shift: boolean, toggle: boolean) {
    setSelected((values) =>
      selectEntries(
        values,
        visible().map((e) => e.id),
        entry.id,
        anchor,
        shift,
        toggle || multiple(),
      ),
    );
    if (!shift) anchor = entry.id;
  }
  function action(action: FolderRequest["action"], entries: readonly FolderEntry[] = selection()) {
    const location = state.page()?.location;
    if (
      location &&
      !state.busy() &&
      props.onAction &&
      (!props.actions || props.actions.includes(action)) &&
      entries.every((e) => e.readable !== false && e.kind !== "link")
    )
      props.onAction({ action, location, entries });
  }
  function open(entry: FolderEntry) {
    if (entry.kind === "directory") {
      state.navigate(entry);
      return;
    }
    if (entry.readable === false || entry.kind === "link") return;
    if (canPreview(entry) && props.provider.preview) expandFile(entry);
    else if (entry.kind === "audio") action("play", [entry]);
  }
  const canUse = () =>
    !!props.onAction &&
    !state.busy() &&
    selection().length > 0 &&
    selection().every((e) => e.readable !== false && e.kind !== "link");
  const supports = (action: FolderRequest["action"]) =>
    !props.actions || props.actions.includes(action);
  const playable = () => canUse() && selection().every((e) => e.kind === "audio");
  function favorite() {
    const item = selection()[0] ?? state.page()?.location;
    if (item && (!("kind" in item) || item.kind === "directory"))
      setFavorites((values) =>
        values.some((v) => v.id === item.id && v.rootId === item.rootId)
          ? values.filter((v) => v.id !== item.id || v.rootId !== item.rootId)
          : [...values, { id: item.id, rootId: item.rootId, name: item.name }],
      );
  }
  return (
    <section
      ref={(el) => {
        surface = el;
      }}
      tabindex="-1"
      class="folder-browser"
      data-sort-scope
      aria-label="Explorateur des dossiers de la bibliothèque"
    >
      <div
        class="folder-browser-navigation-view"
        inert={!!full()}
        style={{ visibility: full() ? "hidden" : undefined }}
      >
        <FolderToolbar
          state={state}
          query={query()}
          setQuery={setQuery}
          multiple={multiple()}
          setMultiple={setMultiple}
          grid={grid()}
          setGrid={setGrid}
          preview={preview()}
          setPreview={setPreview}
        />
        <div class="folder-browser-workspace">
          <FolderSidebar roots={props.roots} favorites={favorites()} state={state} />
          <div class="folder-browser-main">
            <FolderBreadcrumbs state={state} />
            <FolderFilters
              sort={sort()}
              setSort={setSort}
              reverse={reverse()}
              setReverse={setReverse}
              hidden={hidden()}
              setHidden={setHidden}
              audio={audio()}
              setAudio={setAudio}
            />
            <FolderActions
              play={playable() && supports("play")}
              append={
                canUse() &&
                selection().every((e) => e.kind === "audio" || e.kind === "directory") &&
                supports("append")
              }
              view={
                !state.busy() &&
                selection().length === 1 &&
                !!props.provider.preview &&
                canPreview(selection()[0]!)
              }
              reveal={canUse() && supports("reveal") && selection().length === 1}
              favorited={favorites().some(
                (item) =>
                  item.id === (selection()[0] ?? state.page()?.location)?.id &&
                  item.rootId === (selection()[0] ?? state.page()?.location)?.rootId,
              )}
              favorite={
                !!state.page() &&
                !state.busy() &&
                selection().length <= 1 &&
                (!selection()[0] || selection()[0]?.kind === "directory")
              }
              copy={
                !!state.page() && !state.busy() && !!props.onAction && supports("copy-location")
              }
              onPlay={() => action("play")}
              onAppend={() => action("append")}
              onView={() => expandFile(selection()[0])}
              onReveal={() => action("reveal")}
              onFavorite={favorite}
              onCopy={() => action("copy-location", [])}
            />
            <div class="folder-browser-list" data-sort-scroll>
              <Show when={state.denied()}>
                {(entry) => (
                  <div role="alert" class="folder-browser-error folder-browser-denied">
                    <Icon name="lock" />
                    {t(
                      "Accès refusé au dossier « {0} ». Vérifiez ses droits d’accès, puis actualisez.",
                      entry().name,
                    )}
                  </div>
                )}
              </Show>
              <Show when={state.error()}>
                <div role="alert" class="folder-browser-error">
                  {state.error()} <Button onClick={state.retry}>Réessayer</Button>
                </div>
              </Show>
              <Show when={state.busy()}>
                <div role="status" class="folder-browser-loading">
                  Chargement… <Button onClick={state.cancel}>Annuler</Button>
                </div>
              </Show>
              <Show
                when={visible().length}
                fallback={
                  <div class="folder-browser-empty">
                    <Icon name="folder" />
                    <p>
                      {state.busy()
                        ? "Lecture du dossier…"
                        : state.page()?.entries.length
                          ? "Aucun élément ne correspond au filtre."
                          : state.page()
                            ? "Ce dossier est vide."
                            : "Choisissez une bibliothèque."}
                    </p>
                  </div>
                }
              >
                <FolderRows
                  entries={visible()}
                  selected={selectedIds()}
                  grid={grid()}
                  busy={state.busy()}
                  multiple={multiple()}
                  choose={choose}
                  open={open}
                  all={() => setSelected(visible().map((e) => e.id))}
                  up={state.up}
                  canPlay={(e) =>
                    !state.busy() &&
                    !!props.onAction &&
                    supports("play") &&
                    e.kind === "audio" &&
                    e.readable !== false
                  }
                  canDownload={(e) =>
                    !state.busy() &&
                    !!props.onAction &&
                    supports("download") &&
                    e.kind !== "directory" &&
                    e.kind !== "link" &&
                    e.readable !== false
                  }
                  play={(e) => action("play", [e])}
                  download={(e) => action("download", [e])}
                />
              </Show>
              <Show when={state.page()?.nextCursor}>
                <Button disabled={state.busy()} onClick={state.more}>
                  Charger la suite
                </Button>
              </Show>
            </div>
          </div>
          <Show when={preview()}>
            <FolderPreview
              entries={selection()}
              provider={props.provider}
              reading={full() ? undefined : reading}
              onExpand={(entry) => {
                if (!state.busy()) expandFile(entry);
              }}
            />
          </Show>
        </div>
        <FolderFooter
          visible={visible().length}
          loaded={state.page()?.entries.length ?? 0}
          selected={selection().length}
          more={!!state.page()?.nextCursor}
        />
      </div>
      <Show when={full()}>
        {(entry) => (
          <FolderContentView entry={entry()} reading={reading} full onClose={closeFile} />
        )}
      </Show>
    </section>
  );
}
