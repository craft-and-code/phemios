import { createSignal, createUniqueId, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";

/** A terminal one-shot result and an independent cancellation action. */
export type TidalTest = (clientId: string) => { finished: Promise<void>; cancel: () => void };

/** The only form value is the application identifier from the developer portal. */
export function TidalConnection(props: {
  descriptionId: string;
  clientId: string;
  verified: boolean;
  persistent?: boolean | undefined;
  rightsConsent?: boolean | undefined;
  test: TidalTest;
  onClientId: (value: string) => void;
  onVerified: (verified: boolean) => void;
  onClose: () => void;
}) {
  const fieldId = createUniqueId();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();
  let pending: ReturnType<TidalTest> | undefined;
  onCleanup(() => {
    pending?.cancel();
    pending = undefined;
  });

  async function submit() {
    if (busy()) return;
    setBusy(true);
    setError(undefined);
    props.onVerified(false);
    const request = props.test(props.clientId);
    pending = request;
    try {
      await request.finished;
      if (pending === request) props.onVerified(true);
    } catch (failure) {
      if (pending === request)
        setError(
          failure instanceof Error ? failure.message : t("Le test de connexion TIDAL a échoué."),
        );
    } finally {
      if (pending === request) {
        pending = undefined;
        setBusy(false);
      }
    }
  }

  return (
    <>
      <p id={props.descriptionId}>
        {t(
          props.rightsConsent
            ? "Autorisez Phémios à consulter les droits de votre compte sur le site de TIDAL."
            : props.persistent
              ? "TIDAL s’ouvrira dans votre navigateur pour autoriser l’accès à votre collection."
              : "TIDAL s’ouvrira dans votre navigateur pour autoriser la lecture de votre profil.",
        )}
      </p>
      <form
        class="tidal-connection-form"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div class="tidal-connection-field">
          <label for={fieldId}>{t("Client ID")}</label>
          <input
            id={fieldId}
            name="client_id"
            type="text"
            value={props.clientId}
            required
            maxLength={128}
            pattern={"[A-Za-z0-9._~\\-]+"}
            autocomplete="off"
            autocapitalize="none"
            autocorrect="off"
            spellcheck={false}
            readOnly={busy()}
            autofocus
            onInput={(event) => {
              props.onClientId(event.currentTarget.value);
              setError(undefined);
            }}
          />
        </div>
        <Show when={error()}>
          {(message) => (
            <p class="tidal-connection-status feedback-error" role="alert">
              {message()}
            </p>
          )}
        </Show>
        <Show when={busy() || props.verified}>
          <p class="tidal-connection-status" role="status">
            {t(
              busy()
                ? "Terminez l’autorisation TIDAL dans votre navigateur."
                : props.persistent
                  ? props.rightsConsent
                    ? "Autorisation TIDAL terminée."
                    : "Compte TIDAL connecté."
                  : "Connexion TIDAL vérifiée.",
            )}
          </p>
        </Show>
        <div class="confirmation-actions">
          <ActionButton type="button" onClick={props.onClose}>
            {t(busy() ? "Annuler" : "Fermer")}
          </ActionButton>
          <ActionButton type="submit" class="primary" disabled={busy()} busy={busy()}>
            {t(
              props.rightsConsent
                ? "Continuer sur TIDAL"
                : props.persistent
                  ? "Se connecter"
                  : "Tester la connexion",
            )}
          </ActionButton>
        </div>
      </form>
    </>
  );
}
