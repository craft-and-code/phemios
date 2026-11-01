import { t } from "../i18n";
/** Keep the common preset library vocabulary consistent across profile hosts. */
export function presetLabels() {
  return {
    title: t("Préréglages DSP"),
    refresh: t("Actualiser"),
    choose: t("Choisir un préréglage"),
    apply: t("Appliquer aux prochaines lectures"),
    name: t("Nom du préréglage"),
    save: t("Enregistrer le profil courant"),
    copy: t("Dupliquer"),
    rename: t("Renommer"),
    replace: t("Remplacer par le profil courant"),
    delete: t("Supprimer"),
    confirm: t("Confirmer"),
    cancel: t("Annuler"),
    import: t("Importer un préréglage JSON"),
    export: t("Exporter le préréglage"),
    download: t("Télécharger le JSON"),
    document: t("Préréglage JSON exporté"),
    tooLarge: t("Le préréglage est trop volumineux."),
  };
}
