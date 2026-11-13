import { activeNativeSessionConflict } from "../library/connection-recovery";
import { ActionButton } from "./ActionButton";
import { importLocalServerProfile, type LocalServerProfile } from "../platform/desktop";
import { ConnectionActions } from "./ConnectionActions";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import { createSignal, Show, createEffect, on } from "solid-js";
import { readLoginPreference, saveLoginPreference } from "../library/login-preference";
import { useLibrary } from "../library/context";
/** Successful login names are remembered; passwords and bearer credentials stay ephemeral. */
export function ConnectionPanel() {
  const library = useLibrary();
  const [preferenceError, setPreferenceError] = createSignal("");
  let remembered: ReturnType<typeof readLoginPreference>;
  try {
    remembered = readLoginPreference(localStorage);
  } catch {
    setPreferenceError(t("Le nom d’utilisateur mémorisé est indisponible."));
  }
  const initialServer = remembered?.server ?? "http://127.0.0.1:3412";
  const [server, setServer] = createSignal(initialServer);
  const [username, setUsername] = createSignal(
    remembered?.server === initialServer ? remembered.username : "",
  );
  const [password, setPassword] = createSignal("");
  const [localProfile, setLocalProfile] = createSignal<LocalServerProfile>();
  const [importing, setImporting] = createSignal(false);
  async function importProfile() {
    if (importing()) return;
    setImporting(true);
    setPreferenceError("");
    try {
      const value = await importLocalServerProfile();
      if (value) {
        setLocalProfile(value);
        setServer(value.address);
        setUsername(value.username);
        setPassword("");
      }
    } catch (error) {
      setPreferenceError(error instanceof Error ? error.message : String(error));
    } finally {
      setImporting(false);
    }
  }
  const [disconnecting, setDisconnecting] = createSignal(false);
  const [syncMessage, setSyncMessage] = createSignal("");
  const [syncing, setSyncing] = createSignal(false);
  let syncGeneration = 0;
  createEffect(
    on(library.serverSession, () => {
      syncGeneration++;
      setSyncing(false);
      setSyncMessage("");
    }),
  );
  async function synchronize(signal: AbortSignal) {
    const session = library.serverSession();
    if (!session || library.busy()) return;
    const ticket = ++syncGeneration;
    const current = () =>
      ticket === syncGeneration && !signal.aborted && session === library.serverSession();
    const cancel = () => {
      if (ticket === syncGeneration) setSyncing(false);
    };
    signal.addEventListener("abort", cancel, { once: true });
    setSyncing(true);
    setSyncMessage("");
    try {
      await library.sync("server", signal);
      const snapshot = library.publicSnapshot("server");
      if (current() && !library.error())
        setSyncMessage(
          t(
            "Catalogue connu rechargé : {0} albums. Pour découvrir des fichiers déplacés ou ajoutés, lancez un scan des dossiers.",
            snapshot?.catalogueOnDemand?.albums ?? snapshot?.albums.length ?? 0,
          ),
        );
    } finally {
      signal.removeEventListener("abort", cancel);
      cancel();
    }
  }

  async function disconnect() {
    if (disconnecting()) return;
    setDisconnecting(true);
    try {
      await library.disconnect();
    } finally {
      setDisconnecting(false);
    }
  }
  return (
    <div class="settings-connection">
      <section class="connection-panel" aria-label={t("Connexion Aède")}>
        <Show
          when={library.serverSession()}
          fallback={
            <form
              method="post"
              aria-label={t("Connexion Aède")}
              onSubmit={async (event) => {
                event.preventDefault();
                if (library.busy() || importing() || disconnecting() || library.demo) return;
                const secret = password();
                setPassword("");
                await library.connect(
                  server(),
                  username(),
                  secret,
                  localProfile()?.address === server() ? localProfile()?.certificate : undefined,
                );
                const session = library.serverSession();
                if (session) {
                  try {
                    saveLoginPreference(localStorage, session.server, session.account.username);
                    setPreferenceError("");
                  } catch {
                    setPreferenceError(
                      t("Connexion réussie, mais le nom d’utilisateur n’a pas pu être mémorisé."),
                    );
                  }
                }
              }}
            >
              <p class="eyebrow">{t("VOTRE SERVEUR AÈDE")}</p>
              <ActionButton
                type="button"
                icon="download"
                busy={importing()}
                disabled={library.busy() || library.demo}
                onClick={() => void importProfile()}
              >
                {t("Importer la connexion de l’application Aède")}
              </ActionButton>
              <Show when={localProfile()}>
                <small>
                  {t("Certificat public local importé. Le mot de passe reste nécessaire.")}
                </small>
              </Show>
              <label>
                {t("Serveur")}{" "}
                <input
                  required
                  name="server"
                  type="url"
                  autocomplete="url"
                  spellcheck={false}
                  value={server()}
                  onInput={(event) => {
                    setServer(event.currentTarget.value);
                    setLocalProfile(undefined);
                  }}
                />
              </label>
              <label>
                {t("Compte")}{" "}
                <input
                  required
                  name="username"
                  autocomplete="username"
                  autocapitalize="none"
                  autocorrect="off"
                  spellcheck={false}
                  value={username()}
                  onInput={(event) => setUsername(event.currentTarget.value)}
                />
              </label>
              <label>
                {t("Mot de passe")}{" "}
                <input
                  required
                  name="password"
                  type="password"
                  enterkeyhint="go"
                  autocomplete="current-password"
                  value={password()}
                  onInput={(event) => setPassword(event.currentTarget.value)}
                />
              </label>
              <button
                type="submit"
                class="primary"
                disabled={library.busy() || library.demo || importing() || disconnecting()}
              >
                {library.busy() ? t("Connexion et synchronisation…") : t("Se connecter")}
              </button>
              <Show when={activeNativeSessionConflict(library.error())}>
                <ActionButton
                  type="button"
                  icon="disconnect"
                  busy={disconnecting()}
                  disabled={library.busy() || library.demo}
                  onClick={() => void disconnect()}
                >
                  {t("Se déconnecter")}
                </ActionButton>
              </Show>
              <Show when={library.demo}>
                <p class="muted">
                  {t("La connexion utilise le pont natif de l’application desktop.")}
                </p>
              </Show>
              <small>
                {t(
                  "Le nom d’utilisateur est mémorisé sur cet appareil. Le mot de passe est demandé à chaque connexion.",
                )}{" "}
              </small>
            </form>
          }
        >
          <p>
            {library.connected() ? t("Connecté") : t("Session")} :{" "}
            {library.serverSession()?.account.username}
          </p>
          <Show when={!library.connected()}>
            <p role="status">
              {t(
                "Connexion perdue ou session expirée. Si nécessaire, déconnectez-vous puis reconnectez-vous.",
              )}{" "}
            </p>
          </Show>
          <p class="muted">{library.serverSession()?.server}</p>
          <ConnectionActions
            identity={library.serverSession()}
            syncing={syncing()}
            blocked={library.busy() && !syncing()}
            disconnecting={disconnecting()}
            onSync={synchronize}
            onDisconnect={() => void disconnect()}
          />
        </Show>
        <Feedback
          message={library.serverSession() ? syncMessage() : ""}
          onClose={() => setSyncMessage("")}
        />
        <Feedback error message={preferenceError()} />
        <Feedback error message={library.error()} />
      </section>
    </div>
  );
}
