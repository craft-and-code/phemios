import { Show } from "solid-js";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import { t } from "../i18n";
import type { HqPlayerSettings } from "../library/hqplayer-settings";
/** Device-local connection presentation; the host alone saves settings and contacts HQPlayer. */
export function HqPlayerSettingsView(props: {
  value: HqPlayerSettings;
  busy: boolean;
  native: boolean;
  message: string;
  error: string;
  onField: (key: keyof HqPlayerSettings, value: string) => void;
  onSave: (test: boolean) => void;
  onDisconnect: () => void;
  onClearError: () => void;
}) {
  return (
    <section class="settings-card hqplayer-settings">
      <h2>HQPlayer</h2>
      <p>
        {t(
          "HQPlayer Desktop ou Embedded doit être installé séparément. Le calcul audio et le choix du DAC sont réalisés sur sa machine.",
        )}
      </p>
      <p>
        {t(
          "Activez le contrôle réseau dans HQPlayer. Les pistes doivent être accessibles depuis sa machine dans un dossier partagé ; aucune clé Aède ne lui est transmise.",
        )}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          props.onSave(true);
        }}
      >
        <div class="settings-field-grid">
          <label>
            {t("Adresse HQPlayer")}
            <input
              value={props.value.host}
              onInput={(e) => props.onField("host", e.currentTarget.value)}
              placeholder="localhost"
            />
          </label>
          <label>
            {t("Port de contrôle")}
            <input
              type="number"
              min="1"
              max="65535"
              value={props.value.port}
              onInput={(e) => props.onField("port", e.currentTarget.value)}
            />
          </label>
        </div>
        <h3>{t("Correspondance des dossiers · facultative")}</h3>
        <div class="settings-field-grid">
          <label>
            {t("Dossier vu par Aède")}
            <input
              value={props.value.from}
              onInput={(e) => props.onField("from", e.currentTarget.value)}
              placeholder="/music"
            />
          </label>
          <label>
            {t("Même dossier vu par HQPlayer")}
            <input
              value={props.value.to}
              onInput={(e) => props.onField("to", e.currentTarget.value)}
              placeholder="/shared/music"
            />
          </label>
        </div>
        <div class="settings-actions">
          <button type="button" disabled={props.busy} onClick={() => props.onSave(false)}>
            <Icon name="check" />
            {t("Enregistrer")}
          </button>
          <button type="submit" disabled={props.busy || !props.native}>
            <Show when={props.busy} fallback={<Icon name="settings" />}>
              <span class="spinner" />
            </Show>
            {t("Tester la connexion")}
          </button>
          <button
            type="button"
            disabled={props.busy || !props.native}
            onClick={() => props.onDisconnect()}
          >
            <Icon name="disconnect" />
            {t("Déconnecter")}
          </button>
        </div>
      </form>
      <p class="muted">
        {t(
          "Sélectionnez ensuite HQPlayer dans Sortie et mode de lecture. Le changement entre HQPlayer et une sortie système arrête la lecture. Les effets DSP, le niveau audio et l'historique confirmé d'Aède ne sont pas disponibles pour cette sortie.",
        )}
      </p>
      <Show when={props.message}>
        <Feedback message={props.message} />
      </Show>
      <Show when={props.error}>
        <Feedback error message={props.error} onClose={props.onClearError} />
      </Show>
    </section>
  );
}
