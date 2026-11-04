import { Show, type JSX } from "solid-js";
import type { M3UKind } from "../library/m3u-files";
import { t } from "../i18n";
/** Keep navigation/categories left and the current list count beside Refresh at the right edge. */
export function M3UToolbar(props: {
  navigation?: JSX.Element;
  kind: M3UKind;
  onChoose: (kind: M3UKind) => void;
  total: number | undefined;
  refresh: JSX.Element;
}) {
  return (
    <div class="m3u-toolbar">
      <div class="m3u-toolbar-start">
        {props.navigation}
        <div class="choices" aria-label={t("Origine des listes M3U")}>
          <button aria-pressed={props.kind === "files"} onClick={() => props.onChoose("files")}>
            {t("Fichiers de la bibliothèque")}
          </button>
          <button aria-pressed={props.kind === "exports"} onClick={() => props.onChoose("exports")}>
            {t("Exports enregistrés")}
          </button>
        </div>
      </div>
      <div class="m3u-toolbar-end">
        <Show when={props.total !== undefined}>
          <span class="muted m3u-list-count">{t("{0} liste(s)", props.total)}</span>
        </Show>
        {props.refresh}
      </div>
    </div>
  );
}
