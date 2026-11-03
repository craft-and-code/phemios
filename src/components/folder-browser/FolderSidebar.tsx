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
    <nav class="folder-browser-sidebar" aria-label="Racines de la bibliothèque">
      <h3>Bibliothèques</h3>
      <For each={props.roots}>
        {(root) => (
          <button
            type="button"
            aria-current={
              props.state.page()?.location.rootId === root.rootId ? "location" : undefined
            }
            onClick={() => props.state.navigate(root)}
          >
            <Icon name="folder" />
            {root.name}
          </button>
        )}
      </For>
      <h3>Favoris</h3>
      <For
        each={props.favorites}
        fallback={<p class="muted">Épinglez un dossier pour le retrouver ici.</p>}
      >
        {(item) => (
          <button type="button" onClick={() => props.state.navigate(item)}>
            <Icon name="star" />
            {item.name}
          </button>
        )}
      </For>
      <p class="folder-browser-scope-note">Navigation limitée aux racines fournies par l’hôte.</p>
    </nav>
  );
}
