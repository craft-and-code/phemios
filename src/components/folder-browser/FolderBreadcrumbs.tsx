import { For, Show } from "solid-js";
import type { createFolderController } from "./controller";
export function FolderBreadcrumbs(props: { state: ReturnType<typeof createFolderController> }) {
  return (
    <nav class="folder-browser-breadcrumbs" aria-label="Chemin du dossier">
      <For each={props.state.page()?.location.trail}>
        {(item, i) => (
          <>
            <Show when={i() > 0}>
              <span aria-hidden="true">/</span>
            </Show>
            <button
              type="button"
              aria-current={item.id === props.state.page()?.location.id ? "page" : undefined}
              onClick={() => props.state.navigate(item)}
            >
              {item.name}
            </button>
          </>
        )}
      </For>
    </nav>
  );
}
