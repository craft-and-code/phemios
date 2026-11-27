import { PasswordInput } from "./PasswordInput";
import { createUniqueId, onMount, onCleanup, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import type { SourceId } from "../library/sources";
import { t } from "../i18n";
/** Password stays controlled and ephemeral; native form validation precedes submission. */
export function AccountSwitchView(props: {
  source: SourceId;
  connecting?: boolean;
  /** Any authenticated source permits cancellation, including when signing into another source. */
  canCancel?: boolean;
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
  const canCancel = () => !busy() && (props.canCancel ?? !props.connecting);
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
          if (canCancel()) props.onClose();
        }}
      >
        <div class="account-switch-heading">
          <h2 id={id}>{t(props.connecting ? "Connexion" : "Changer de compte")}</h2>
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
            props.connecting
              ? "Choisissez votre compte pour ouvrir votre bibliothèque."
              : "La lecture s’arrête avant le changement de compte. Saisissez le mot de passe du compte choisi.",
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
          <PasswordInput
            label={t("Mot de passe")}
            name="password"
            autocomplete="current-password"
            required
            value={props.password}
            disabled={busy()}
            onInput={(event) => props.onPassword(event.currentTarget.value)}
          />
          <Show when={props.needsAdministrator}>
            <p role="status">
              {t(
                "Initialisez d’abord votre compte administrateur dans les Réglages pour conserver vos données et choisir votre mot de passe.",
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
            <ActionButton type="button" disabled={!canCancel()} onClick={props.onClose}>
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
