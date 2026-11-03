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
    [loading, setLoading] = createSignal(false);
  createEffect(() => {
    const entry = props.entry,
      provider = props.provider;
    void props.scope;
    const controller = new AbortController();
    let held: FolderContent | undefined;
    setContent(undefined);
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
          <Show when={value().kind === "image"} fallback={<pre tabindex="0">{value().text}</pre>}>
            <img
              src={value().url}
              alt={props.entry.name}
              onError={() => setError(t("Image illisible."))}
            />
          </Show>
        )}
      </Show>
    </section>
  );
}
