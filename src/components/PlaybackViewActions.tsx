import { Icon } from "./Icon";
import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
/** Queue acquisition stays independent; the drawer supplies its own close control. */
export function PlaybackViewActions(props: {
  children?: JSX.Element;
  receivers?: JSX.Element;
  expanded: boolean;
  queue: boolean;
  onExpand: () => void;
  onQueue: () => void;
}) {
  const label = () =>
    props.expanded
      ? t("Quitter le plein écran de la vue Lecture")
      : t("Afficher la vue Lecture en plein écran");
  return (
    <div class="playback-top-controls">
      <div class="playback-view-actions">
        <div class="playback-receivers" role="group" aria-label={t("Diffusion")}>
          {props.receivers}
        </div>
        {props.children}
        <button
          class="icon-button quiet"
          aria-label={label()}
          title={label()}
          aria-pressed={props.expanded}
          onClick={props.onExpand}
        >
          <Icon name={props.expanded ? "minimize" : "maximize"} />
        </button>
        <Show when={!props.queue}>
          <button
            class="icon-button quiet"
            aria-label={t("Afficher ou masquer la liste de lecture")}
            title={t("Afficher ou masquer la liste de lecture")}
            aria-pressed={props.queue}
            onClick={props.onQueue}
          >
            <Icon name="list" />
          </button>
        </Show>
      </div>
    </div>
  );
}
