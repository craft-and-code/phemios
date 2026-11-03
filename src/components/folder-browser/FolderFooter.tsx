import { Show } from "solid-js";
/** Counts describe the loaded page set; they never imply a recursive library count. */
export function FolderFooter(props: {
  visible: number;
  loaded: number;
  selected: number;
  more: boolean;
}) {
  return (
    <footer class="folder-browser-footer" role="status">
      {props.visible} / {props.loaded} éléments chargés · {props.selected} sélectionné(s)
      <Show when={props.more}> · D’autres éléments restent à charger</Show>
      <span>Maj : plage · ⌘/Ctrl : sélection multiple · Entrée : ouvrir / lire</span>
    </footer>
  );
}
