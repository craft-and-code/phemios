import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import type { createSessionIdle } from "../library/session-idle";
import { sessionIdleMinutes } from "../library/session-idle-options";
import { t } from "../i18n";
/** The server may expire or revoke credentials independently of this device preference. */
export function SessionIdleSettings(props: { session: ReturnType<typeof createSessionIdle> }) {
  return (
    <section class="settings-session-idle">
      <h3>{t("Déconnexion automatique")}</h3>
      <label>
        {t("Après une période d’inactivité")}
        <ChoiceSelect
          value={String(props.session.minutes())}
          onChange={(value) => props.session.setMinutes(Number(value))}
          label={t("Délai de déconnexion automatique")}
          options={sessionIdleMinutes.map((value) => ({
            value: String(value),
            label: value === 0 ? t("Jamais") : t("{0} minutes", value),
          }))}
        />
      </label>
      <p class="muted">
        {t(
          "La lecture en cours empêche la déconnexion. Ce réglage s’applique à cet appareil ; le serveur conserve ses propres limites de session.",
        )}
      </p>
      <Feedback message={props.session.error()} error />
    </section>
  );
}
