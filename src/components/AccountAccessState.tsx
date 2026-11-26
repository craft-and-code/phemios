import { Show } from "solid-js";
import { t } from "../i18n";
import { errorMessage } from "../library/aede-availability";
import { EmptyState } from "./EmptyState";
/** A failed session check has a recovery path and must not appear as an account prohibition. */
export function AccountAccessState(props: { error?: string; pending?: boolean }) {
  return (
    <EmptyState icon={props.error ? "disconnect" : props.pending ? "refresh" : "lock"}>
      <Show
        when={props.error}
        fallback={t(
          props.pending ? "Vérification de l’accès…" : "Accès indisponible pour ce compte.",
        )}
      >
        <span>{t("La session Aède doit être vérifiée. Reconnectez-vous dans les réglages.")}</span>
        <br />
        <span>{errorMessage(props.error)}</span>
      </Show>
      <br />
      <a href="#/settings">{t("Connexion et bibliothèques")}</a>
    </EmptyState>
  );
}
