import { Feedback } from "../Feedback";
import { createSignal, Show } from "solid-js";
import { IconButton } from "../../../packages/ui/IconButton";
import { t } from "../../i18n";
import { Icon } from "../Icon";
import { NoteEditor } from "../NoteEditor";
import type { createFolderContent } from "./content-reading";
import type { FolderEntry } from "./model";

export function FolderContentView(props: {
  entry: FolderEntry;
  reading: ReturnType<typeof createFolderContent>;
  full?: boolean;
  onClose?: () => void;
}) {
  const [formatted, setFormatted] = createSignal(true);
  const markdown = () => /\.(md|markdown)$/i.test(props.entry.name);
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
      <Show when={props.reading.loading()}>
        <p role="status">{t("Chargement de l’aperçu…")}</p>
      </Show>
      <Show when={props.reading.error()}>
        <Feedback error message={props.reading.error()} />
      </Show>
      <Show when={props.reading.content()} keyed>
        {(value) => (
          <div class="folder-content-body">
            <Show
              when={value.kind === "image"}
              fallback={
                <Show
                  when={props.full && markdown() && formatted()}
                  fallback={<pre tabindex="0">{value.text}</pre>}
                >
                  <NoteEditor
                    value={value.text ?? ""}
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
                src={value.url}
                alt={props.entry.name}
                onError={() => props.reading.imageError(value)}
              />
            </Show>
          </div>
        )}
      </Show>
    </section>
  );
}
