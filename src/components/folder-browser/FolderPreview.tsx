import { IconButton } from "../../../packages/ui/IconButton";
import { t } from "../../i18n";
import { For, Show } from "solid-js";
import { FolderContentView } from "./FolderContentView";
import { canPreview, type createFolderContent } from "./content-reading";
import type { FolderProvider } from "./model";
import { Icon } from "../Icon";
import { entryIcon, entryKindLabel, sizeLabel, type FolderEntry } from "./model";
export function FolderPreview(props: {
  entries: readonly FolderEntry[];
  provider: FolderProvider;
  reading?: ReturnType<typeof createFolderContent> | undefined;
  onExpand?: (entry: FolderEntry) => void;
}) {
  const entry = () => (props.entries.length === 1 ? props.entries[0] : undefined);
  return (
    <aside class="folder-browser-preview" aria-label="Aperçu de la sélection">
      <Show
        when={entry()}
        fallback={
          <>
            <Icon name="folder" />
            <h3>
              {props.entries.length ? `${props.entries.length} éléments sélectionnés` : "Aperçu"}
            </h3>
            <p>Sélectionnez un fichier ou un dossier pour afficher ses informations.</p>
          </>
        }
      >
        {(value) => (
          <>
            <div class="folder-browser-preview-icon">
              <Icon name={entryIcon(value().kind)} />
            </div>
            <div class="folder-preview-heading">
              <h3>{value().name}</h3>
              <Show when={canPreview(value()) && props.provider.preview && props.onExpand}>
                <IconButton
                  label={t("Agrandir l’aperçu")}
                  icon={<Icon name="maximize" />}
                  onClick={() => props.onExpand?.(value())}
                />
              </Show>
            </div>
            <dl>
              <dt>Type</dt>
              <dd>{entryKindLabel(value().kind)}</dd>
              <dt>Taille</dt>
              <dd>{value().kind === "directory" ? "Non calculée" : sizeLabel(value().size)}</dd>
              <dt>Accès</dt>
              <dd>
                {value().readable === false
                  ? "Refusé"
                  : value().kind === "link"
                    ? "Lien non parcouru"
                    : value().readable === true
                      ? "Lecture"
                      : t("Non vérifié")}
              </dd>
              <For each={Object.entries(value().details ?? {})}>
                {([key, text]) => (
                  <>
                    <dt>{key}</dt>
                    <dd>{text}</dd>
                  </>
                )}
              </For>
            </dl>
            <Show when={canPreview(value()) && props.reading}>
              {(reading) => <FolderContentView entry={value()} reading={reading()} />}
            </Show>
          </>
        )}
      </Show>
    </aside>
  );
}
