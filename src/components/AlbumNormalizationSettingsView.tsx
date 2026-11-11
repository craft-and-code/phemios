import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
/** Account preference for missing measurements; the engine owns evidence and metering. */
export function AlbumNormalizationSettingsView(props: {
  enabled: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <section class="settings-card">
      <h2>{t("Normalisation de l’album")}</h2>
      <CheckboxRow
        checked={props.enabled}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      >
        {t("Calculer le niveau album manquant avant lecture")}
      </CheckboxRow>
      <p>
        {t(
          "Désactivé par défaut. Les mesures FlacCompagnon, les informations des fichiers et le cache Aède sont réutilisés lorsqu’ils sont valides. Sans mesure disponible, le niveau reste inchangé.",
        )}
      </p>
      <p>
        {t(
          "Activé : Aède mesure l’album complet si nécessaire avant de démarrer. Concerne uniquement la normalisation album en mode DSP ; les réglages s’appliquent aux prochaines préparations.",
        )}
      </p>
    </section>
  );
}
