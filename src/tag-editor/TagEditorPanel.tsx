import { createSignal, Show, type JSX } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { IconButton } from "../../packages/ui/IconButton";
import { Icon } from "../components/Icon";
import { PageLoader } from "../components/PageLoader";
import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import { createTagTable } from "./table-state";
import { TagIdentification } from "./TagIdentification";
import { TagBatch } from "./TagBatch";
import { TagPictures } from "./TagPictures";
import { TagTable } from "./TagTable";
import { TagReview } from "./TagReview";
import { TagNumbering } from "./TagNumbering";
import { TagAdvancedValues } from "./TagAdvancedValues";
import type { TagRow } from "./model";
import type { createTagEditor } from "./controller";
import "./tags.css";
/** Tools occupy a bounded side pane while the table owns the main working surface. */
export function TagEditorPanel(props: {
  editor: ReturnType<typeof createTagEditor>;
  picker: JSX.Element;
  cover: (row: TagRow) => JSX.Element;
  adding?: boolean;
}) {
  const e = props.editor,
    table = createTagTable(e);
  const [pane, setPane] = createSignal<"add" | "selection">("add");
  const [tools, setTools] = createSignal(true);
  const open = () => tools() || !e.rows().length;
  const busy = () => !!props.adding || e.busy();
  const handle = (label: string, icon: string, action: () => void, disabled = false) => (
    <IconButton
      label={t(label)}
      icon={<Icon name={icon} />}
      disabled={disabled || !e.writable()}
      onClick={action}
    />
  );
  return (
    <div class="tag-editor-panel" classList={{ "tag-tools-hidden": !open() }}>
      <aside class="tag-editor-side" hidden={!open()} aria-label={t("Outils de l’éditeur")}>
        <div class="tag-tool-tabs" role="group" aria-label={t("Panneau de l’éditeur")}>
          <Button
            aria-pressed={pane() === "add"}
            onClick={() => setPane("add")}
            icon={<Icon name="plus" />}
          >
            {t("Ajouter")}
          </Button>
          <Button
            aria-pressed={pane() === "selection"}
            onClick={() => setPane("selection")}
            icon={<Icon name="edit" />}
          >
            {t("Sélection")}
            {` (${e.selected().length})`}
          </Button>
        </div>
        <div class="tag-editor-pane tag-picker" hidden={pane() !== "add"}>
          {props.picker}
          <CheckboxRow
            labelProps={{ class: "tag-include-excluded" }}
            checked={e.includeExcluded()}
            disabled={!e.writable()}
            onChange={(event) => e.includeExclusions(event.currentTarget.checked)}
          >
            {t("Inclure les pistes exclues (audio et vidéo)")}
          </CheckboxRow>
        </div>
        <div class="tag-editor-pane" hidden={pane() !== "selection"}>
          <Show when={pane() === "selection" && open() && e.pictures}>
            {(pictures) => <TagPictures editor={e} pictures={pictures()} />}
          </Show>
          <TagNumbering editor={e} order={() => table.rows().map((row) => row.reference)} />
          <TagIdentification editor={e} />
          <TagBatch editor={e} />
          <TagAdvancedValues editor={e} />
        </div>
      </aside>
      <div class="tag-editor-main">
        <div class="tag-editor-toolbar" role="group" aria-label={t("Actions de la sélection")}>
          <div>
            <IconButton
              label={open() ? t("Masquer les outils") : t("Afficher les outils")}
              icon={<Icon name="sidebar" />}
              aria-pressed={open()}
              disabled={!e.rows().length}
              onClick={() => setTools(!open())}
            />
            {handle("Tout sélectionner", "select-all", () => e.select("all"), !e.rows().length)}
            {handle(
              "Ne rien sélectionner",
              "select-none",
              () => e.select("none"),
              !e.selected().length,
            )}
            {handle(
              "Inverser la sélection",
              "select-invert",
              () => e.select("invert"),
              !e.rows().length,
            )}
            <span class="tag-selection-count">
              {t("{0} fichier(s) · {1} sélectionné(s)", e.rows().length, e.selected().length)}
            </span>
          </div>
          <div>
            {handle("Retirer", "trash", () => e.removeSelected(), !e.selected().length)}
            {handle("Annuler les modifications", "undo", () => e.discard(), !e.pending().length)}
            <Button
              tone="primary"
              disabled={!e.writable() || !e.pending().length}
              onClick={() => void e.beginReview().catch(() => {})}
            >
              {t("Vérifier les modifications ({0})", e.pending().length)}
            </Button>
          </div>
        </div>
        <Show when={e.error() && !e.review()}>
          <Feedback error persistent message={e.error()} />
        </Show>
        <Show when={e.notice()}>
          <Feedback persistent message={e.notice()} />
        </Show>
        <div class="tag-table-workspace" aria-busy={busy()}>
          <Show
            when={e.rows().length}
            fallback={
              <div class="empty-state tag-editor-empty">
                <Show when={busy()} fallback={<Icon name="file-edit" />}>
                  <PageLoader inline label={t("Chargement des pistes…")} />
                </Show>
                <p>
                  {busy()
                    ? t("Chargement des pistes…")
                    : t("Ajoutez des pistes pour préparer leurs tags.")}
                </p>
              </div>
            }
          >
            <TagTable editor={e} table={table} cover={props.cover} />
            <Show when={busy()}>
              <div class="tag-table-loading">
                <PageLoader
                  inline
                  label={
                    props.adding ? t("Chargement des pistes…") : t("Vérification des fichiers…")
                  }
                />
              </div>
            </Show>
          </Show>
        </div>
        <div class="tag-editor-hints">
          <Show when={e.rows().length}>
            <span>
              {e.rows().some((row) => row.snapshot.revision === null)
                ? t("Aperçu du catalogue · fichiers vérifiés avant confirmation")
                : t("Tags lus dans les fichiers")}
            </span>
          </Show>
          <details>
            <summary>{t("Aide à l’édition")}</summary>
            <p>
              {t(
                "Un clic pour sélectionner, un second clic espacé pour modifier. Entrée ou F2 au clavier. Cmd/Ctrl + clic pour sélectionner plusieurs lignes, Maj + clic pour une plage. Glissez les lignes avant de les numéroter.",
              )}
            </p>
          </details>
        </div>
      </div>
      <TagReview editor={e} />
    </div>
  );
}
