import { Feedback } from "./Feedback";
import { createSignal, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import type { TidalEntitlementsResult } from "./TidalAlbums";

function accountRights(result: TidalEntitlementsResult) {
  if (result.status === "reported") {
    const products = [result.music && t("Musique"), result.dj && "DJ"].filter(Boolean).join(", ");
    return products
      ? t("Droits signalés par TIDAL : {0}.", products)
      : t("Aucun droit Musique ou DJ signalé par TIDAL.");
  }
  return result.status === "consentRequired"
    ? t("TIDAL demande votre autorisation pour consulter les droits du compte.")
    : t("TIDAL ne fournit pas ce diagnostic pour le moment.");
}

/** Read an account's report only on request. A stored catalogue grant can outlive its scope set. */
export function TidalEntitlements(props: {
  read: () => Promise<TidalEntitlementsResult | null>;
  disabled: boolean;
  onSessionMissing: () => void;
  onConsent: (retry: () => void) => void;
}) {
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal<TidalEntitlementsResult>();
  const [error, setError] = createSignal<string>();
  let alive = true;
  let button: HTMLButtonElement | undefined;
  onCleanup(() => (alive = false));
  async function check() {
    if (!alive || busy() || props.disabled) return;
    const focused = document.activeElement === button;
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      const next = await props.read();
      if (!alive) return;
      if (next) setResult(next);
      else {
        setError(t("La session TIDAL a expiré. Reconnectez votre compte."));
        props.onSessionMissing();
      }
    } catch (cause) {
      if (alive)
        setError(
          cause instanceof Error
            ? cause.message
            : t("Impossible de vérifier les droits du compte TIDAL."),
        );
    } finally {
      if (alive) {
        setBusy(false);
        if (focused && document.activeElement === document.body)
          button?.focus({ preventScroll: true });
      }
    }
  }
  const needsConsent = () => result()?.status === "consentRequired";
  return (
    <div class="streaming-entitlements">
      <div class="streaming-service-actions">
        <ActionButton
          type="button"
          ref={(element) => {
            button = element;
          }}
          busy={busy()}
          disabled={props.disabled}
          onClick={() => {
            if (needsConsent()) props.onConsent(() => void check());
            else void check();
          }}
        >
          {t(
            needsConsent()
              ? "Autoriser la vérification des droits"
              : "Vérifier les droits du compte",
          )}
        </ActionButton>
      </div>
      <div role="status">
        <Show when={result()}>
          {(value) => (
            <p>
              {accountRights(value())}{" "}
              <Show when={value().status === "reported"}>
                {t("La lecture intégrale dépend aussi des droits du lecteur TIDAL.")}
              </Show>
            </p>
          )}
        </Show>
        <Show when={error()}>
          {(message) => <Feedback error title="TIDAL" message={message()} />}
        </Show>
      </div>
    </div>
  );
}
