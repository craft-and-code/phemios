import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { t } from "../i18n";
/** Native compatibility settings presentation, independent of account/device providers. */
export function PlaybackCompatibilityView(props: {
  rate: number;
  alac: boolean;
  disabled: boolean;
  onRate: (rate: number) => void;
  onAlac: (enabled: boolean) => void;
}) {
  return (
    <>
      <section class="settings-card">
        <h2>{t("Conversion DSD vers PCM")}</h2>
        <label>
          {t("Fréquence du profil d’écoute")}
          <ChoiceSelect
            value={props.rate}
            disabled={props.disabled}
            onChange={(event: string) => props.onRate(Number(event))}
            label={[t("Fréquence du profil d’écoute")].join("")}
            options={[
              { value: String("88200"), label: ["88,2 kHz"].join("") },
              { value: String("176400"), label: ["176,4 kHz"].join("") },
              { value: String("352800"), label: ["352,8 kHz"].join("") },
            ]}
          />
        </label>
        <p>
          {t(
            "88,2 kHz par défaut. S’applique aux prochaines pistes DSD préparées, avant l’adaptation à la sortie. Le filtre d’écoute à 30 kHz est conservé ; une fréquence supérieure ne garantit pas un meilleur son.",
          )}
        </p>
      </section>
      <section class="settings-card">
        <h2>{t("Compatibilité ALAC")}</h2>
        <CheckboxRow
          checked={props.alac}
          disabled={props.disabled}
          onChange={(event) => props.onAlac(event.currentTarget.checked)}
        >
          {t("Supposer l’ordre Apple lorsque la disposition des canaux manque")}
        </CheckboxRow>
        <p>
          {t(
            "Désactivé par défaut. Concerne les ALAC multicanaux et s’applique à la prochaine ouverture de la piste. Les dispositions déclarées incohérentes restent refusées.",
          )}
        </p>
      </section>
    </>
  );
}
