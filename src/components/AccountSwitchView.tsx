import { createUniqueId, onMount, onCleanup, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { AccountAvatarFace } from "./AccountAvatarFace";
import type { HomeAvatarInstrument } from "../home/avatar-instruments";
import type { SourceId } from "../library/sources";
import { t } from "../i18n";
export function SidebarAccountButton(props: {
  name: string;
  username: string;
  avatarUrl?: string | undefined;
  avatarInstrument?: HomeAvatarInstrument | undefined;
  identity?: unknown;
  busy: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      class="sidebar-account"
      type="button"
      aria-haspopup="dialog"
      disabled={props.busy}
      onClick={props.onOpen}
      title={t("Changer de compte")}
    >
      <span class="sidebar-account-avatar">
        <AccountAvatarFace
          name={props.name}
          url={props.avatarUrl}
          instrument={props.avatarInstrument}
          identity={props.identity}
        />
      </span>
      <span class="sidebar-account-label">
        <strong>{props.name || t("Se connecter")}</strong>
        <small>{props.username || t("Changer de compte")}</small>
      </span>
    </button>
  );
}
/** Password stays controlled and ephemeral; native form validation precedes submission. */
export function AccountSwitchView(props: {
  source: SourceId;
  local: boolean;
  options: readonly { value: string; label: string }[];
  selected: string;
  username: string;
  server: string;
  password: string;
  pending?: "login" | "logout" | "local" | undefined;
  blocked: boolean;
  needsAdministrator: boolean;
  error: string;
  onSource: (value: SourceId) => void;
  onSelect: (value: string) => void;
  onUsername: (value: string) => void;
  onServer: (value: string) => void;
  onPassword: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  onManage: () => void;
  onDisconnect?: (() => void) | undefined;
  onManagedLogin?: (() => void) | undefined;
}) {
  const busy = () => !!props.pending;
  let dialog!: HTMLDialogElement;
  const id = createUniqueId();
  let previous: Element | null = null;
  onMount(() => {
    previous = document.activeElement;
    dialog.showModal();
  });
  onCleanup(() => {
    dialog.close();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  });
  return (
    <Portal>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class="confirmation-dialog account-switch-dialog"
        aria-labelledby={id}
        onCancel={(event) => {
          event.preventDefault();
          if (!busy()) props.onClose();
        }}
      >
        <div class="account-switch-heading">
          <h2 id={id}>{t("Changer de compte")}</h2>
          <Show when={props.onDisconnect || props.pending === "logout"}>
            <ActionButton
              type="button"
              class="quiet"
              busy={props.pending === "logout"}
              disabled={busy()}
              onClick={props.onDisconnect}
            >
              {t("Se déconnecter")}
            </ActionButton>
          </Show>
        </div>
        <p class="muted">
          {t(
            "La lecture s’arrête avant le changement de compte. Saisissez le mot de passe du compte choisi.",
          )}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy() && !props.blocked && props.username.trim() && props.password)
              props.onSubmit();
          }}
        >
          <label>
            {t("Bibliothèque")}
            <ChoiceSelect
              label={t("Bibliothèque")}
              disabled={busy()}
              value={props.source}
              options={[
                { value: "local", label: t("Local"), disabled: !props.local },
                { value: "server", label: t("Serveur") },
              ]}
              onChange={(value) => props.onSource(value as SourceId)}
            />
          </label>
          <Show when={props.source === "server"}>
            <label>
              {t("Adresse du serveur")}
              <input
                name="server"
                autocomplete="url"
                type="url"
                required
                value={props.server}
                disabled={busy()}
                onInput={(event) => props.onServer(event.currentTarget.value)}
              />
            </label>
          </Show>
          <label>
            {t("Comptes disponibles")}
            <ChoiceSelect
              label={t("Comptes disponibles")}
              value={props.selected}
              disabled={busy()}
              options={[{ value: "", label: t("Un autre compte") }, ...props.options]}
              onChange={props.onSelect}
            />
          </label>
          <label>
            {t("Identifiant")}
            <input
              name="username"
              autofocus
              autocomplete="username"
              autocapitalize="none"
              autocorrect="off"
              spellcheck={false}
              required
              value={props.username}
              disabled={busy()}
              onInput={(event) => props.onUsername(event.currentTarget.value)}
            />
          </label>
          <label>
            {t("Mot de passe")}
            <input
              name="password"
              type="password"
              autocomplete="current-password"
              required
              value={props.password}
              disabled={busy()}
              onInput={(event) => props.onPassword(event.currentTarget.value)}
            />
          </label>
          <Show when={props.needsAdministrator}>
            <p role="status">
              {t(
                "Créez d’abord un compte administrateur personnel pour pouvoir revenir à vos réglages.",
              )}
            </p>
          </Show>
          <Feedback error persistent message={props.error} />
          <Show when={props.onManagedLogin || props.pending === "local"}>
            <ActionButton
              type="button"
              busy={props.pending === "local"}
              disabled={busy()}
              onClick={props.onManagedLogin}
            >
              {t("Se connecter au compte local")}
            </ActionButton>
          </Show>
          <div class="confirmation-actions account-switch-actions">
            <button
              class="quiet account-manage-link"
              type="button"
              disabled={busy()}
              onClick={props.onManage}
            >
              {t("Gérer les comptes")}
            </button>
            <ActionButton type="button" disabled={busy()} onClick={props.onClose}>
              {t("Annuler")}
            </ActionButton>
            <ActionButton
              type="submit"
              icon="users"
              busy={props.pending === "login"}
              disabled={busy() || props.blocked || !props.username.trim() || !props.password}
            >
              {t("Se connecter")}
            </ActionButton>
          </div>
        </form>
      </dialog>
    </Portal>
  );
}
