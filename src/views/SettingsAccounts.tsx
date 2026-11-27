import { patchAccount, revokeAccountSessions } from "../library/account-edit";
import { SessionIdleSettings } from "../components/SessionIdleSettings";
import { AccountRoleControl } from "../components/AccountRoleControl";
import { promoteAccount } from "../library/account-promote";
import { PasswordInput } from "../components/PasswordInput";
import { rememberLogin } from "../library/known-logins";
import { deleteAccount } from "../library/account-delete";
import { AccountDeleteView } from "../components/AccountDeleteView";
import {
  accountSessionForSource,
  changeAccountForSession,
  changePasswordForSession,
} from "../library/account-password";
import { createAccountDrafts } from "../library/account-drafts";
import { sourceLabel } from "../library/sources";
import { RoleHelp } from "../components/RoleHelp";
import { SubsonicAccess } from "./SubsonicAccess";
import { Feedback } from "../components/Feedback";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { AccountDisplayNameForm } from "../components/AccountDisplayNameForm";
import { t } from "../i18n";
import { createEffect, on, createSignal, For, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { createAccountList, managedLocalAccount, type Account } from "../library/account-list";
/** Aède retains password, role and last-administrator policy. The owned local principal is protected. */
export function SettingsAccounts() {
  const library = useLibrary();
  const [draft, setDraft] = createAccountDrafts(library.session, library.source);
  const [busy, setBusy] = createSignal(false);
  const username = () => draft.username,
    setUsername = (value: string) => setDraft("username", value),
    password = () => draft.password,
    setPassword = (value: string) => setDraft("password", value),
    role = () => draft.role,
    setRole = (value: string) => setDraft("role", value),
    error = () => draft.error,
    setError = (value: string) => setDraft("error", value),
    currentPassword = () => draft.currentPassword,
    setCurrentPassword = (value: string) => setDraft("currentPassword", value),
    newPassword = () => draft.newPassword,
    setNewPassword = (value: string) => setDraft("newPassword", value);
  const administrative = () => library.session()?.account.role === "admin";
  const accounts = createAccountList(library.session, library.source);
  const managed = (account: Account) => managedLocalAccount(account, library.source());
  const localOwner = library.savedSettings.localAccount;
  const needsInitialization = () =>
    library.source() === "local" &&
    (library.session()?.account.username === "phemios-local" || accounts.values().some(managed));
  const [deleting, setDeleting] = createSignal<Account>();
  const [promoting, setPromoting] = createSignal<Account>();
  createEffect(
    on(
      () => [library.session(), library.source()],
      () => {
        setDeleting(undefined);
        setPromoting(undefined);
      },
    ),
  );
  async function initializeDefault(name: string, password: string) {
    setBusy(true);
    let initialized: ReturnType<typeof library.localSession>;
    try {
      await library.initializeLocalAccount(name, password);
      const owner = library.localSession();
      initialized = owner;
      if (!owner || owner.account.id !== "local" || owner.account.username !== name.toLowerCase())
        return;
      await library.savedSettings.saveAccountName(owner, name);
      rememberLogin(localStorage, { source: "local", server: "local", username: name });
      await accounts.refresh();
    } catch (failure) {
      if (library.source() === "local" && initialized && initialized === library.localSession())
        setError(String(failure));
      throw failure;
    } finally {
      setBusy(false);
    }
  }
  const deletionDisabled = (account: Account) =>
    account.id === library.session()?.account.id ||
    (account.enabled &&
      account.role === "admin" &&
      !accounts
        .values()
        .some((other) => other.id !== account.id && other.enabled && other.role === "admin"));
  async function remove(account: Account) {
    const owner = library.session(),
      source = library.source();
    if (!owner || busy() || deleting() !== account || deletionDisabled(account)) return;
    const current = () =>
      owner === library.session() && source === library.source() && deleting() === account;
    await perform(async () => {
      if (await deleteAccount(account, source, owner, current)) setDeleting(undefined);
    });
  }
  async function promote(account: Account) {
    const owner = library.session(),
      source = library.source();
    if (!owner || busy() || promoting() !== account) return;
    const current = () =>
      owner === library.session() && source === library.source() && promoting() === account;
    await perform(async () => {
      if (await promoteAccount(account, source, owner, current)) setPromoting(undefined);
    });
  }
  const locked = (account: Account) =>
    !!account.parental_locked_by && account.parental_locked_by !== library.session()?.account.id;
  async function perform(
    work: (
      owner: NonNullable<ReturnType<typeof library.session>>,
      source: ReturnType<typeof library.source>,
    ) => Promise<unknown>,
    target?: Account,
  ) {
    if (busy()) return;
    const owner = library.session(),
      source = library.source();
    if (!owner) return;
    setBusy(true);
    setError("");
    try {
      if (target) {
        await changeAccountForSession({
          targetOwner: target.id,
          ...accountSessionForSource(library, source),
          change: (captured) => work(captured, source),
        });
      } else await work(owner, source);
      if (owner === library.session() && source === library.source()) await accounts.refresh();
    } catch (e) {
      if (owner === library.session() && source === library.source()) setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function patch(account: Account, body: Record<string, unknown>) {
    await perform((owner, source) => patchAccount(account, body, source, owner), account);
  }
  return (
    <div class="settings-card settings-accounts">
      <h2>{t("Comptes Aède")}</h2>
      <SessionIdleSettings session={library.idleSession} />
      <Show when={library.origins().length > 1}>
        <div class="choices" aria-label={t("Bibliothèque à administrer")}>
          <For each={library.origins()}>
            {(source) => (
              <button
                aria-pressed={library.source() === source}
                onClick={() => library.chooseSource(source)}
              >
                {sourceLabel(source)}
              </button>
            )}
          </For>
        </div>
      </Show>
      <p class="muted">
        {t("Bibliothèque sélectionnée :")}{" "}
        {library.source() === "local" ? t("Local") : t("Serveur")}
        {t(". Les comptes et annotations restent propres à chaque Aède.")}{" "}
      </p>
      <Show when={!library.session()}>
        <p class="notice">{t("Activez le moteur local ou connectez un serveur.")}</p>
      </Show>
      <Show when={library.session()}>
        <p class="active-account">
          {t("Compte actif :")} {library.savedSettings.accountName()} ·{" "}
          {library.session()?.account.role}
        </p>
      </Show>
      <Show when={library.session()?.account.role !== "auditor" ? localOwner() : undefined} keyed>
        {(owner) => (
          <AccountDisplayNameForm
            value={library.savedSettings.localAccountName()}
            save={(name) => library.savedSettings.saveAccountName(owner, name)}
            disabled={busy() || library.busy()}
            initialize={needsInitialization() ? initializeDefault : undefined}
          />
        )}
      </Show>
      <Show
        when={administrative()}
        fallback={
          <p class="muted">
            {t("Connectez un compte administrateur pour gérer les comptes Aède.")}{" "}
          </p>
        }
      >
        <Show when={accounts.error()}>
          <Feedback error persistent message={String(accounts.error())} />
        </Show>
        <div class="account-rows">
          <For each={accounts.values()}>
            {(account) => (
              <div class="account-row">
                <strong>
                  {account.id === localOwner()?.account.id
                    ? library.savedSettings.accountName()
                    : account.username}
                  <Show when={locked(account)}> · {t("Verrouillé")}</Show>
                </strong>
                <AccountRoleControl
                  username={account.username}
                  role={account.role}
                  disabled={busy() || locked(account) || managed(account)}
                  confirming={promoting() === account}
                  busy={busy()}
                  error={error()}
                  onRole={(role) => void patch(account, { role })}
                  onOpen={() => {
                    setError("");
                    setPromoting(account);
                  }}
                  onCancel={() => {
                    if (!busy()) {
                      setPromoting(undefined);
                      setError("");
                    }
                  }}
                  onConfirm={() => void promote(account)}
                />

                <button
                  disabled={busy() || locked(account) || managed(account)}
                  onClick={() => void patch(account, { enabled: !account.enabled })}
                >
                  {account.enabled ? t("Désactiver") : t("Activer")}
                </button>
                <button
                  disabled={busy() || locked(account) || managed(account)}
                  onClick={() =>
                    void perform(
                      (owner, source) => revokeAccountSessions(account, source, owner),
                      account,
                    )
                  }
                >
                  {t("Révoquer les sessions")}{" "}
                </button>
                <Show when={!managed(account) && !locked(account)}>
                  <details>
                    <summary>{t("Modifier ce compte")}</summary>
                    <form
                      method="post"
                      aria-label={t("Modifier ce compte")}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (busy()) return;
                        const form = new FormData(e.currentTarget);
                        const newName = String(form.get("username") ?? "");
                        const secret = String(form.get("password") ?? "");
                        if (!newName.trim() && !secret) return;
                        e.currentTarget.reset();
                        void patch(account, {
                          ...(newName ? { username: newName } : {}),
                          ...(secret ? { password: secret } : {}),
                        });
                      }}
                    >
                      <label>
                        {t("Nom d’utilisateur")}{" "}
                        <input
                          name="username"
                          autocapitalize="none"
                          autocorrect="off"
                          spellcheck={false}
                          placeholder={account.username}
                        />
                      </label>
                      <PasswordInput
                        label={t("Nouveau mot de passe")}
                        name="password"
                        autocomplete="new-password"
                      />
                      <button type="submit" disabled={busy()}>
                        {t("Enregistrer")}
                      </button>
                    </form>
                    <div class="settings-actions">
                      <AccountDeleteView
                        username={account.username}
                        disabled={busy() || deletionDisabled(account)}
                        confirming={deleting() === account}
                        busy={busy()}
                        error={error()}
                        onOpen={() => {
                          setError("");
                          setDeleting(account);
                        }}
                        onCancel={() => {
                          if (!busy()) {
                            setDeleting(undefined);
                            setError("");
                          }
                        }}
                        onConfirm={() => void remove(account)}
                      />
                    </div>
                  </details>
                </Show>
              </div>
            )}
          </For>
        </div>
        <Show when={!needsInitialization() && !accounts.loading() && !accounts.error()}>
          <form
            method="post"
            class="account-form"
            aria-labelledby="create-aede-account"
            onSubmit={(e) => {
              e.preventDefault();
              if (busy()) return;
              if (needsInitialization()) return;
              const secret = password();
              setPassword("");
              void perform(() =>
                requestAede(
                  "/api/admin/v1/accounts",
                  {},
                  "POST",
                  { username: username(), password: secret, role: role() },
                  library.source(),
                ),
              );
            }}
          >
            <h3 id="create-aede-account">{t("Créer un compte")}</h3>
            <label>
              {t("Nom d’utilisateur")}{" "}
              <input
                required
                name="username"
                autocapitalize="none"
                autocorrect="off"
                spellcheck={false}
                value={username()}
                onInput={(e) => setUsername(e.currentTarget.value)}
              />
            </label>
            <PasswordInput
              label={t("Mot de passe")}
              required
              autocomplete="new-password"
              name="password"
              value={password()}
              onInput={(e) => setPassword(e.currentTarget.value)}
            />
            <label>
              <span class="role-label">
                {t("Rôle")} <RoleHelp />
              </span>
              <ChoiceSelect
                label={t("Rôle")}
                value={role()}
                onChange={setRole}
                options={[
                  { value: "user", label: t("Utilisateur") },
                  { value: "auditor", label: t("Auditeur") },
                  { value: "admin", label: t("Administrateur") },
                ]}
              />
            </label>
            <button type="submit" disabled={busy()}>
              {t("Créer")}
            </button>
          </form>
        </Show>
      </Show>
      <Show
        when={
          library.session() &&
          !managedLocalAccount(library.session()!.account, library.source()) &&
          library.session()?.account.role !== "auditor"
        }
      >
        <form
          method="post"
          class="account-form"
          aria-labelledby="change-aede-password"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy()) return;
            const source = library.source();
            const body = { current_password: currentPassword(), new_password: newPassword() };
            setCurrentPassword("");
            setNewPassword("");
            void perform(() =>
              changePasswordForSession({
                ...accountSessionForSource(library, source),
                change: (owner) =>
                  requestAede("/api/auth/v1/password", {}, "PUT", body, source, owner),
              }),
            );
          }}
        >
          <h3 id="change-aede-password">{t("Changer mon mot de passe")}</h3>
          <PasswordInput
            label={t("Mot de passe actuel")}
            required
            autocomplete="current-password"
            name="current-password"
            value={currentPassword()}
            onInput={(e) => setCurrentPassword(e.currentTarget.value)}
          />
          <PasswordInput
            label={t("Nouveau mot de passe")}
            required
            autocomplete="new-password"
            name="new-password"
            value={newPassword()}
            onInput={(e) => setNewPassword(e.currentTarget.value)}
          />
          <button type="submit" disabled={busy()}>
            {t("Modifier et se déconnecter")}
          </button>
        </form>
      </Show>
      <Show when={administrative() && library.session()} keyed>
        {(owner) => (
          <SubsonicAccess
            owner={owner}
            source={library.source()}
            accounts={accounts.values().filter((account) => !managed(account) && !locked(account))}
            current={() => library.session() === owner}
          />
        )}
      </Show>
      <Show when={!deleting() && !promoting()}>
        <Feedback error message={error()} onClose={() => setError("")} />
      </Show>
    </div>
  );
}
