import { t } from "../../i18n";
import { For } from "solid-js";
import { Icon } from "../Icon";
import type { createFolderController } from "./controller";
import type { DirectoryRef } from "./model";
export function FolderSidebar(props: {
  roots: readonly DirectoryRef[];
  favorites: readonly DirectoryRef[];
  state: ReturnType<typeof createFolderController>;
}) {
  return (
    <nav class="folder-browser-sidebar" aria-label={t("Racines de la bibliothèque")}>
      <h3>{t("Bibliothèques")}</h3>
      <For each={props.roots}>
        {(root) => (
          <button
            type="button"
            title={root.name}
            aria-current={
              props.state.page()?.location.rootId === root.rootId ? "location" : undefined
            }
            onClick={() => props.state.navigate(root)}
          >
            <Icon name="folder" />
            <span>{root.name}</span>
          </button>
        )}
      </For>
      <h3>{t("Favoris")}</h3>
      <For
        each={props.favorites}
        fallback={<p class="muted">{t("Épinglez un dossier pour le retrouver ici.")}</p>}
      >
        {(item) => (
          <button type="button" title={item.name} onClick={() => props.state.navigate(item)}>
            <Icon name="star" />
            <span>{item.name}</span>
          </button>
        )}
      </For>
      <p class="folder-browser-scope-note">
        {t("Navigation limitée aux racines fournies par l’hôte.")}
      </p>
    </nav>
  );
}
