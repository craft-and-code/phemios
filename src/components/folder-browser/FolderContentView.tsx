import { NoteEditor } from "../NoteEditor";
import { previewFormat } from "./preview-format";
import { t } from "../../i18n";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { IconButton } from "../../../packages/ui/IconButton";
import { Icon } from "../Icon";
import type { FolderContent, FolderEntry, FolderProvider } from "./model";
/** Content is inert text or a host-owned image URL; retiring a view aborts and releases it. */
export function canPreview(entry: FolderEntry) {
  return (
    entry.readable !== false &&
    entry.kind !== "link" &&
    entry.kind !== "directory" &&
    previewFormat(entry.name) !== undefined
  );
}
export function FolderContentView(props: {
  entry: FolderEntry;
  provider: FolderProvider;
  scope: unknown;
  full?: boolean;
  onClose?: () => void;
}) {
  const [content, setContent] = createSignal<FolderContent>(),
    [error, setError] = createSignal(""),
    [loading, setLoading] = createSignal(false),
    [formatted, setFormatted] = createSignal(true);
  const markdown = () => /\.(md|markdown)$/i.test(props.entry.name);
  createEffect(() => {
    const entry = props.entry,
      provider = props.provider;
    void props.scope;
    const controller = new AbortController();
    let held: FolderContent | undefined;
    setContent(undefined);
    setFormatted(true);
    setError("");
    setLoading(true);
    void (async () => {
      try {
        if (!provider.preview || !canPreview(entry))
          throw Error(t("Aperçu indisponible pour ce fichier."));
        held = await provider.preview(entry, controller.signal);
        if (controller.signal.aborted) {
          held.dispose?.();
          return;
        }
        setContent(held);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    onCleanup(() => {
      controller.abort();
      held?.dispose?.();
    });
  });
  return (
    <section
      ref={(el) => {
        if (props.full)
          queueMicrotask(() => {
            if (el.isConnected) el.focus();
          });
      }}
      class="folder-content-view"
      classList={{ "is-full": props.full }}
      aria-label={t("Contenu de {0}", props.entry.name)}
      tabindex={props.full ? 0 : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape" && props.full) {
          event.preventDefault();
          props.onClose?.();
        }
      }}
    >
      <Show when={props.full}>
        <header class="folder-content-header">
          <strong>{props.entry.name}</strong>
          <Show when={markdown()}>
            <div class="folder-markdown-modes" role="group" aria-label={t("Affichage Markdown")}>
              <IconButton
                icon={<Icon name="code" />}
                label={t("Texte brut")}
                aria-pressed={!formatted()}
                onClick={() => setFormatted(false)}
              />
              <IconButton
                icon={<Icon name="book" />}
                label={t("Mise en forme")}
                aria-pressed={formatted()}
                onClick={() => setFormatted(true)}
              />
            </div>
          </Show>
          <IconButton
            label={t("Fermer le fichier")}
            icon={<Icon name="close" />}
            onClick={props.onClose}
          />
        </header>
      </Show>
      <Show when={loading()}>
        <p role="status">{t("Chargement de l’aperçu…")}</p>
      </Show>
      <Show when={error()}>
        <p role="alert">{error()}</p>
      </Show>
      <Show when={content()}>
        {(value) => (
          <div class="folder-content-body">
            <Show
              when={value().kind === "image"}
              fallback={
                <Show
                  when={props.full && markdown() && formatted()}
                  fallback={<pre tabindex="0">{value().text}</pre>}
                >
                  <NoteEditor
                    value={value().text ?? ""}
                    label={t("Contenu Markdown")}
                    disabled
                    viewOnly
                    onChange={() => {}}
                    onRead={() => {}}
                    onUnavailable={() => {}}
                  />
                </Show>
              }
            >
              <img
                src={value().url}
                alt={props.entry.name}
                onError={() => setError(t("Image illisible."))}
              />
            </Show>
          </div>
        )}
      </Show>
    </section>
  );
}
