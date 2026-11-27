import "./ListenBrainzSettingsView.css";
import { Show } from "solid-js";
import { ApiKeyField } from "./ApiKeyField";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import type { ListenBrainzStatus } from "../library/listenbrainz";
/** Props-only provider configuration; existing key and checkbox controls retain their usual states. */
export function ListenBrainzSettingsView(props: {
  account: string;
  supported: boolean | undefined;
  readonly: boolean;
  value: string;
  status: ListenBrainzStatus | undefined;
  busy: boolean;
  error: string;
  onInput: (value: string) => void;
  onSave: (remove: boolean) => void;
  onEnabled: (enabled: boolean) => void;
  onSync: () => void;
}) {
  return (
    <section class="listenbrainz-settings">
      <h3>ListenBrainz</h3>
      <p class="muted">{t("Compte concerné : {0}", props.account)}</p>
      <p>
        {t(
          "Envoyez les écoutes confirmées de vos pistes à ListenBrainz pour retrouver votre historique, vos statistiques et vos recommandations. Les écoutes envoyées sont publiques.",
        )}
      </p>
      <ApiKeyField
        label={t("Clé ListenBrainz (jeton personnel)")}
        value={props.value}
        configured={props.status?.configured === true}
        disabled={props.readonly || props.supported !== true || !props.status}
        busy={props.busy}
        removable={props.status?.configured === true}
        onInput={props.onInput}
        onSave={props.onSave}
      />
      <p class="muted">
        <a href="https://listenbrainz.org/settings/" target="_blank" rel="noopener noreferrer">
          {t("Obtenir mon jeton ListenBrainz")}
        </a>
        {" · "}
        {t(
          "Le jeton reste dans les données privées de Phémios. Sa suppression efface également la file ListenBrainz, sans modifier l’historique Aède.",
        )}
      </p>
      <CheckboxRow
        checked={props.status?.enabled === true}
        disabled={
          props.readonly || props.busy || !props.status?.configured || props.supported !== true
        }
        onChange={(event) => {
          const enabled = event.currentTarget.checked;
          event.currentTarget.checked = props.status?.enabled === true;
          props.onEnabled(enabled);
        }}
      >
        {t("Envoyer automatiquement mes prochaines écoutes")}
      </CheckboxRow>
      <Show when={props.status?.configured}>
        <p class="muted" role="status">
          {t("Profil ListenBrainz : {0}", props.status?.username ?? "")}
          {" · "}
          {t(
            "{0} écoute(s) envoyée(s), {1} en attente",
            props.status?.sent ?? 0,
            props.status?.pending ?? 0,
          )}
        </p>
        <ActionButton
          type="button"
          icon="refresh"
          busy={props.busy}
          disabled={props.readonly || props.busy || !props.status?.enabled}
          onClick={props.onSync}
        >
          {t("Synchroniser les écoutes")}
        </ActionButton>
      </Show>
      <Show when={props.supported === false}>
        <p class="notice">
          {t("ListenBrainz nécessite une version à jour de l’application desktop Phémios.")}
        </p>
      </Show>
      <Feedback error persistent message={props.error} />
    </section>
  );
}
