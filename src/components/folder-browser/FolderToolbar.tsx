import { SearchInput } from "../SearchField";
import { Button } from "../../../packages/ui/Button";
import { IconButton } from "../../../packages/ui/IconButton";
import { createRefreshIndicator } from "./refresh";
import { Icon } from "../Icon";
import type { createFolderController } from "./controller";
export function FolderToolbar(props: {
  state: ReturnType<typeof createFolderController>;
  query: string;
  setQuery: (v: string) => void;
  multiple: boolean;
  setMultiple: (value: boolean) => void;
  grid: boolean;
  setGrid: (v: boolean) => void;
  preview: boolean;
  setPreview: (v: boolean) => void;
}) {
  const refresh = createRefreshIndicator(props.state.busy, () => props.state.refresh());
  return (
    <header class="folder-browser-toolbar">
      <div class="folder-browser-navigation">
        <IconButton
          label="Précédent"
          disabled={!props.state.canBack()}
          onClick={props.state.back}
          icon={<Icon name="back" />}
        />
        <IconButton
          label="Suivant"
          disabled={!props.state.canForward()}
          onClick={props.state.forward}
          icon={
            <span class="folder-browser-forward">
              <Icon name="back" />
            </span>
          }
        />
        <IconButton
          label="Dossier parent"
          disabled={(props.state.page()?.location.trail.length ?? 0) < 2}
          onClick={props.state.up}
          icon={<Icon name="up" />}
        />
        <IconButton
          label="Actualiser"
          disabled={!props.state.page() || props.state.busy() || refresh.active()}
          aria-busy={refresh.active()}
          onClick={refresh.run}
          icon={
            <span class="folder-browser-refresh" classList={{ "is-refreshing": refresh.active() }}>
              <Icon name="refresh" />
            </span>
          }
        />
      </div>
      <label class="folder-browser-search">
        <Icon name="search" />
        <SearchInput
          placeholder="Filtrer les éléments chargés"
          aria-label="Filtrer les éléments chargés"
          value={props.query}
          onInput={(e) => props.setQuery(e.currentTarget.value)}
        />
      </label>
      <IconButton
        label="Vue liste"
        aria-pressed={!props.grid}
        onClick={() => props.setGrid(false)}
        icon={<Icon name="list" />}
      />
      <IconButton
        label="Vue grille"
        aria-pressed={props.grid}
        onClick={() => props.setGrid(true)}
        icon={<Icon name="grid" />}
      />
      <Button
        icon={<Icon name="check" />}
        tone={props.multiple ? "primary" : "secondary"}
        aria-pressed={props.multiple}
        title="Sélectionner plusieurs éléments sans entrer dans les dossiers"
        onClick={() => props.setMultiple(!props.multiple)}
      >
        Sélection multiple
      </Button>
      <Button
        icon={<Icon name="eye" />}
        title="Aperçu"
        tone={props.preview ? "primary" : "secondary"}
        aria-pressed={props.preview}
        onClick={() => props.setPreview(!props.preview)}
      >
        Aperçu
      </Button>
    </header>
  );
}
