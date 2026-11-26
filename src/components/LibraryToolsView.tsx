import { For, Show } from "solid-js";
import { t, locale } from "../i18n";
import { ChoiceSelect } from "./ChoiceSelect";
import { ActionButton } from "./ActionButton";
import type { MergePage, DocumentPreview } from "../library/library-tools";
import "./LibraryTools.css";
const summaryLabels: Record<string, string> = {
  catalog: "Catalogue",
  conclusions: "Analyses enregistrées",
  personal: "Données personnelles",
  sources: "Sources",
  accounts: "Comptes",
  parental: "Contrôle parental",
  integrity: "Références d’intégrité",
  physical_photos: "Photos de la collection physique",
  made_at: "Date de la sauvegarde",
  managed_principal_preserved: "Administrateur local Phémios conservé",
  records: "Informations sources",
  added: "Ajouts",
  updated: "Modifications",
  kept: "Éléments conservés",
  decisions: "Décisions",
  source_changes: "Décisions de sources",
  scan_required: "Nouveau scan nécessaire",
};
/** Pure administration cards. Native file dialogs and all catalogue decisions belong to the host/Aède. */
export function LibraryToolsView(props: {
  busy: boolean;
  merges?: MergePage | undefined;
  spelling: string;
  filedAs: string;
  format: string;
  preview?: DocumentPreview | null | undefined;
  onName: (key: "spelling" | "filedAs", value: string) => void;
  onFormat: (value: string) => void;
  onMerge: () => unknown;
  onRemove: (spelling: string) => unknown;
  onExport: (kind: string) => unknown;
  onPreview: (kind: DocumentPreview["kind"]) => unknown;
  onApply: () => unknown;
  onCancel: () => unknown;
}) {
  const formats = () => [
    { value: "catalog", label: t("Catalogue JSON") },
    { value: "graph", label: t("Graphe JSON avec provenance") },
    { value: "albums", label: t("Albums CSV") },
    { value: "tracks", label: t("Pistes CSV") },
  ];
  const value = (key: string, entry: string | number | boolean) =>
    key === "made_at" && typeof entry === "number"
      ? new Date(entry * 1000).toLocaleString(locale())
      : typeof entry === "boolean"
        ? entry
          ? t("Oui")
          : t("Non")
        : ({
            replace: t("Remplacer"),
            preserve: t("Conserver"),
            unreadable_preserved: t("Partie illisible — données actuelles conservées"),
          }[String(entry)] ?? String(entry));
  return (
    <div class="library-tools">
      <section class="library-tools-card">
        <h3>{t("Sauvegarde complète d’Aède")}</h3>
        <p class="muted">
          {t(
            "Catalogue, analyses, références d’intégrité, données personnelles, sources, comptes et contrôle parental. Les fichiers audio et les images sont à sauvegarder séparément.",
          )}
        </p>
        <div class="library-tools-actions">
          <ActionButton
            icon="download"
            disabled={props.busy}
            onClick={() => props.onExport("backup")}
          >
            {t("Créer une sauvegarde complète")}
          </ActionButton>
          <ActionButton
            icon="upload"
            disabled={props.busy}
            onClick={() => props.onPreview("backup")}
          >
            {t("Examiner une sauvegarde à restaurer")}
          </ActionButton>
        </div>
      </section>
      <section class="library-tools-card">
        <h3>{t("Exporter le catalogue")}</h3>
        <div class="library-tools-actions">
          <ChoiceSelect
            value={props.format}
            options={formats()}
            label={t("Format d’export du catalogue")}
            disabled={props.busy}
            onChange={props.onFormat}
          />
          <ActionButton
            icon="download"
            disabled={props.busy}
            onClick={() => props.onExport(props.format)}
          >
            {t("Exporter")}
          </ActionButton>
        </div>
        <p class="muted">
          {t(
            "Le graphe conserve les sources et vos décisions personnelles ; il ne remplace pas une sauvegarde complète.",
          )}
        </p>
      </section>
      <section class="library-tools-card">
        <h3>{t("Sources manuelles et règles")}</h3>
        <p class="muted">
          {t(
            "Exportez les informations sources ou un modèle à compléter, puis examinez le fichier avant son import. Les règles personnelles importées sont rattachées à votre compte.",
          )}
        </p>
        <div class="library-tools-actions">
          <ActionButton
            icon="download"
            disabled={props.busy}
            onClick={() => props.onExport("sources")}
          >
            {t("Exporter les sources")}
          </ActionButton>
          <ActionButton
            icon="download"
            disabled={props.busy}
            onClick={() => props.onExport("source_template")}
          >
            {t("Créer un modèle de sources manuelles")}
          </ActionButton>
          <ActionButton
            icon="upload"
            disabled={props.busy}
            onClick={() => props.onPreview("sources")}
          >
            {t("Importer des sources")}
          </ActionButton>
        </div>
        <div class="library-tools-actions">
          <ActionButton
            icon="download"
            disabled={props.busy}
            onClick={() => props.onExport("rules")}
          >
            {t("Exporter les règles")}
          </ActionButton>
          <ActionButton
            icon="upload"
            disabled={props.busy}
            onClick={() => props.onPreview("rules")}
          >
            {t("Importer des règles")}
          </ActionButton>
        </div>
      </section>
      <Show when={props.preview}>
        {(preview) => (
          <section class="library-tools-card">
            <h3>{t("Aperçu avant application")}</h3>
            <dl class="library-tools-preview">
              <For each={Object.entries(preview().summary)}>
                {([key, entry]) => (
                  <Show when={summaryLabels[key]}>
                    <div>
                      <dt>{t(summaryLabels[key]!)}</dt>
                      <dd>{value(key, entry)}</dd>
                    </div>
                  </Show>
                )}
              </For>
            </dl>
            <Show when={preview().kind === "backup"}>
              <p class="notice">
                {t(
                  "La restauration remplace les parties indiquées et peut déconnecter les comptes. Arrêtez la lecture et les tâches Aède avant de continuer. Une panne pendant l’écriture peut nécessiter de terminer la restauration.",
                )}
              </p>
            </Show>
            <div class="library-tools-actions">
              <ActionButton class="primary" disabled={props.busy} onClick={props.onApply}>
                {preview().kind === "backup"
                  ? t("Restaurer cette sauvegarde")
                  : t("Appliquer cet import")}
              </ActionButton>
              <ActionButton disabled={props.busy} onClick={props.onCancel}>
                {t("Annuler")}
              </ActionButton>
            </div>
          </section>
        )}
      </Show>
      <section class="library-tools-card">
        <h3>{t("Regrouper des variantes de noms d’artiste")}</h3>
        <p class="muted">
          {t(
            "Ces règles modifient le classement commun au prochain scan. Les alias et les étiquettes des fichiers restent distincts ; deux identifiants MusicBrainz différents ne peuvent pas être fusionnés.",
          )}
        </p>
        <For each={props.merges?.items}>
          {(row) => (
            <div class="credit-editor-row">
              <div>
                <strong>
                  {row.spelling} → {row.filed_as}
                </strong>
                <small>
                  {row.pending_scan ? t("En attente du prochain scan") : t("Règle enregistrée")}
                </small>
              </div>
              <ActionButton
                icon="undo"
                disabled={props.busy}
                onClick={() => props.onRemove(row.spelling)}
              >
                {t("Retirer le regroupement")}
              </ActionButton>
            </div>
          )}
        </For>
        <form
          class="library-tools-form"
          onSubmit={(event) => {
            event.preventDefault();
            props.onMerge();
          }}
        >
          <label>
            {t("Variante à regrouper")}
            <input
              required
              maxlength={512}
              autocomplete="off"
              value={props.spelling}
              onInput={(event) => props.onName("spelling", event.currentTarget.value)}
            />
          </label>
          <label>
            {t("Nom sous lequel la classer")}
            <input
              required
              maxlength={512}
              autocomplete="off"
              value={props.filedAs}
              onInput={(event) => props.onName("filedAs", event.currentTarget.value)}
            />
          </label>
          <div class="library-tools-actions">
            <ActionButton
              type="submit"
              icon="check"
              disabled={
                props.busy || !props.merges || !props.spelling.trim() || !props.filedAs.trim()
              }
            >
              {t("Enregistrer le regroupement")}
            </ActionButton>
          </div>
        </form>
      </section>
    </div>
  );
}
