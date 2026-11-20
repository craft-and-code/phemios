import { Show, createSignal, createUniqueId, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../i18n";
import type { QobuzAccount } from "../platform/desktop";
import { ActionButton } from "./ActionButton";

function QobuzSignInDialog(props: { onCancel: () => void }) {
  let dialog!: HTMLDialogElement;
  const heading = createUniqueId();
  onMount(() => dialog.showModal());
  onCleanup(() => dialog.close());
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog"
        aria-labelledby={heading}
        aria-describedby={heading + "-description"}
        onClose={props.onCancel}
      >
        <h2 id={heading}>{t("Connexion à {0}", "Qobuz")}</h2>
        <p id={heading + "-description"}>
          {t("Terminez la connexion sur le site de Qobuz, puis revenez dans Phémios.")}
        </p>
        <form method="dialog" class="confirmation-actions">
          <ActionButton type="submit" autofocus>
            {t("Annuler")}
          </ActionButton>
        </form>
      </dialog>
    </Portal>
  );
}

/** Mount one card per native account. Dismissing the dialog also retires its loopback listener. */
export function QobuzAccountControls(props: { account: QobuzAccount }) {
  const [status, setStatus] = createSignal<Awaited<ReturnType<QobuzAccount["status"]>>>();
  const [reading, setReading] = createSignal(true);
  const [pending, setPending] = createSignal<ReturnType<QobuzAccount["connect"]>>();
  const [disconnecting, setDisconnecting] = createSignal(false);
  const [error, setError] = createSignal<string>();
  let alive = true;
  let connectButton: HTMLButtonElement | undefined;
  let disconnectButton: HTMLButtonElement | undefined;
  onMount(() => void readStatus());
  onCleanup(() => {
    alive = false;
    pending()?.cancel();
  });

  async function readStatus() {
    setError(undefined);
    setReading(true);
    try {
      const current = await props.account.status();
      if (alive) setStatus(current);
    } catch (cause) {
      if (alive)
        setError(
          cause instanceof Error ? cause.message : t("Impossible de vérifier la session Qobuz."),
        );
    } finally {
      if (alive) setReading(false);
    }
  }

  async function connect() {
    if (!status()?.configured || status()?.connected || pending() || reading()) return;
    setError(undefined);
    let request: ReturnType<QobuzAccount["connect"]> | undefined;
    try {
      request = props.account.connect();
      setPending(request);
      await request.finished;
      if (alive && pending() === request) setStatus({ connected: true, configured: true });
    } catch (cause) {
      if (alive && pending() === request)
        setError(cause instanceof Error ? cause.message : t("La connexion à Qobuz a échoué."));
    } finally {
      if (alive && pending() === request) {
        setPending(undefined);
        (status()?.connected ? disconnectButton : connectButton)?.focus({ preventScroll: true });
      }
    }
  }

  async function disconnect() {
    if (!status()?.connected || disconnecting()) return;
    setDisconnecting(true);
    setError(undefined);
    try {
      await props.account.disconnect();
      if (alive) setStatus((old) => old && { ...old, connected: false });
    } catch (cause) {
      if (alive)
        setError(cause instanceof Error ? cause.message : t("La déconnexion de Qobuz a échoué."));
    } finally {
      if (alive) {
        setDisconnecting(false);
        (status()?.connected ? disconnectButton : connectButton)?.focus({ preventScroll: true });
      }
    }
  }
  return (
    <>
      <p role="status">
        {reading()
          ? t("Vérification de la session Qobuz…")
          : status()?.connected
            ? t("Session Qobuz enregistrée")
            : status()?.configured
              ? t("Non connecté")
              : status()
                ? t("La connexion Qobuz nécessite les identifiants d’application de Phémios.")
                : undefined}
      </p>
      <div class="streaming-service-actions">
        <ActionButton
          type="button"
          ref={(button) => {
            connectButton = button;
          }}
          disabled={
            reading() ||
            !status()?.configured ||
            status()?.connected ||
            Boolean(pending()) ||
            disconnecting()
          }
          onClick={() => void connect()}
        >
          {t("Connexion")}
        </ActionButton>
        <ActionButton
          type="button"
          ref={(button) => {
            disconnectButton = button;
          }}
          busy={disconnecting()}
          disabled={reading() || !status()?.connected || disconnecting()}
          onClick={() => void disconnect()}
        >
          {t("Déconnexion")}
        </ActionButton>
        <Show when={!reading() && !status() && error()}>
          <ActionButton type="button" onClick={() => void readStatus()}>
            {t("Réessayer")}
          </ActionButton>
        </Show>
      </div>
      <Show when={error()}>
        {(message) => (
          <p class="feedback-error" role="alert">
            {message()}
          </p>
        )}
      </Show>
      <Show when={pending()} keyed>
        {(request) => (
          <QobuzSignInDialog
            onCancel={() => {
              if (!alive || pending() !== request) return;
              setPending(undefined);
              setReading(true);
              request.cancel();
              const refresh = async () => {
                if (!alive) return;
                await readStatus();
                // The original trigger was disabled when the browser dismissed the dialog.
                if (alive && document.activeElement === document.body)
                  (status()?.connected ? disconnectButton : connectButton)?.focus({
                    preventScroll: true,
                  });
              };
              void request.finished.then(refresh, refresh);
            }}
          />
        )}
      </Show>
    </>
  );
}
