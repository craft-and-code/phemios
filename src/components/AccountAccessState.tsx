import { PageLoader } from "./PageLoader";
import { Show } from "solid-js";
import { t } from "../i18n";
import { errorMessage } from "../library/aede-availability";
import { EmptyState } from "./EmptyState";
/** A failed session check has a recovery path and must not appear as an account prohibition. */
export function AccountAccessState(props: {
  restoring?: boolean;
  error?: string;
  pending?: boolean;
  anonymous?: boolean;
  onConnect?: () => void;
}) {
  return (
    <Show when={!props.restoring} fallback={<PageLoader result />}>
      <EmptyState
        icon={props.error ? "disconnect" : props.pending && !props.anonymous ? "refresh" : "lock"}
      >
        <Show
          when={props.error}
          fallback={t(
            props.anonymous
              ? "Connectez-vous à votre compte pour accéder à la bibliothèque."
              : props.pending
                ? "Vérification de l’accès…"
                : "Accès indisponible pour ce compte.",
          )}
        >
          <span>
            {t("La session Aède doit être vérifiée. Reconnectez-vous dans les réglages.")}
          </span>
          <br />
          <span>{errorMessage(props.error)}</span>
        </Show>
        <br />
        <Show when={props.onConnect}>
          <button type="button" aria-haspopup="dialog" onClick={() => props.onConnect?.()}>
            {t(props.anonymous ? "Connexion" : "Changer de compte")}
          </button>{" "}
        </Show>
        <a href="#/settings">{t("Connexion et bibliothèques")}</a>
      </EmptyState>
    </Show>
  );
}
