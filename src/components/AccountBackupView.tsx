import { Show } from "solid-js";
import { t } from "../i18n";
import type { DocumentPreview } from "../library/library-tools";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { ConfirmationDialog } from "./ConfirmationDialog";
/** Personal archive bytes remain native; this view receives only counts and an opaque ticket. */
export function AccountBackupView(props: {
  name: string;
  connected: boolean;
  readOnly: boolean;
  busy: boolean;
  preview: DocumentPreview | null;
  confirm: boolean;
  error: string;
  message: string;
  onExport: () => void;
  onExamine: () => void;
  onAskRestore: () => void;
  onRestore: () => void;
  onCancel: () => void;
  onDismissConfirmation: () => void;
}) {
  return (
    <section class="settings-card">
      <h2>{t("Sauvegarde de mon compte")}</h2>
      <p>
        {t(
          "Favoris, notes, étoiles, historiques, listes de lecture, collections, réglages du compte et photos des objets physiques. Seules vos données sont exportées, sans mots de passe ni clés API.",
        )}
      </p>
      <Show when={props.connected}>
        <p class="muted">{t("Compte sauvegardé : {0}", props.name)}</p>
      </Show>
      <div class="settings-actions">
        <ActionButton
          icon="upload"
          disabled={!props.connected || props.busy}
          onClick={props.onExport}
        >
          {t("Exporter mes données")}
        </ActionButton>
        <ActionButton
          icon="download"
          disabled={!props.connected || props.readOnly || props.busy}
          onClick={props.onExamine}
        >
          {t("Importer mes données")}
        </ActionButton>
      </div>
      <Show when={props.busy}>
        <p role="status">{t("Opération en cours…")}</p>
      </Show>
      <Show when={props.preview}>
        {(preview) => (
          <div class="backup-review">
            <h3>{t("Aperçu avant restauration")}</h3>
            <p>
              {t(
                "{0} annotations · {1} listes de lecture · {2} collections · {3} objets physiques · {4} photos",
                Number(preview().summary.annotations),
                Number(preview().summary.playlists),
                Number(preview().summary.collections),
                Number(preview().summary.physical_items),
                Number(preview().summary.photos),
              )}
            </p>
            <p>
              {t(
                "La restauration remplace uniquement les données du compte connecté. Les autres comptes, leurs accès et les règles parentales sont conservés. Arrêtez la lecture avant de continuer.",
              )}
            </p>
            <div class="settings-actions">
              <ActionButton
                icon="check"
                disabled={props.busy || props.readOnly}
                onClick={props.onAskRestore}
              >
                {t("Restaurer mes données")}
              </ActionButton>
              <ActionButton icon="close" disabled={props.busy} onClick={props.onCancel}>
                {t("Annuler")}
              </ActionButton>
            </div>
          </div>
        )}
      </Show>
      <Feedback error persistent message={props.error} />
      <Feedback persistent message={props.message} />
      <Show when={props.confirm}>
        <ConfirmationDialog
          title={t("Restaurer les données de mon compte")}
          description={t(
            "Remplacer les données personnelles de « {0} » par cette sauvegarde ? Conservez une copie actuelle avant de continuer. Cette action ne change aucun autre compte.",
            props.name,
          )}
          confirmLabel={t("Restaurer mes données")}
          busy={props.busy}
          onConfirm={props.onRestore}
          onCancel={props.onDismissConfirmation}
        />
      </Show>
    </section>
  );
}
