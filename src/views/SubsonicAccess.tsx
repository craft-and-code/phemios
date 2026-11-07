import { createMemo, createSignal, For, Show } from "solid-js";
import { ActionButton } from "../components/ActionButton";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import type { Account } from "../library/account-list";
import { createDiagnosticRead } from "../library/diagnostic-read";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { copyText } from "../platform/clipboard";
import { isNative, requestAede } from "../platform/desktop";

type Key = { id: string; label: string; created_at: number };

export function SubsonicAccess(props: {
  owner: AccountSession;
  source: SourceId;
  accounts: readonly Account[];
  current: () => boolean;
}) {
  const [open, setOpen] = createSignal(false),
    [username, select] = createSignal("");
  const [label, setLabel] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  const [failure, setFailure] = createSignal(""),
    [revoke, setRevoke] = createSignal("");
  const owner = props.owner,
    source = props.source;
  const account = createMemo(() =>
    username() ? props.accounts.find((entry) => entry.username === username()) : props.accounts[0],
  );
  const path = (name: string) => `/api/admin/v1/accounts/${encodeURIComponent(name)}/subsonic`;
  const options = () =>
    props.accounts.map((entry) => ({ value: entry.username, label: entry.username }));
  const scope = createMemo(() => {
    const target = account();
    return isNative() && open() && target && props.current() ? { target } : false;
  });
  const [issued, setIssued] = createSignal<{ scope: ReturnType<typeof scope>; secret: string }>();
  const token = () => (issued()?.scope === scope() ? issued()?.secret : undefined);
  const keys = createDiagnosticRead(scope, async ({ target }, admission) => {
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
    if (!admission.current()) return [];
    if (!status.capabilities?.includes("subsonic_keys_v1"))
      throw new Error(t("Mettez à jour puis redémarrez Aède pour gérer les clés Subsonic."));
    return requestAede<Key[]>(path(target.username), {}, "GET", null, source, owner);
  });
  async function change(id?: string) {
    const held = scope();
    if (!held || busy() || !keys.current() || (!id && (!held.target.enabled || !label().trim())))
      return;
    setBusy(true);
    setFailure("");
    setIssued(undefined);
    try {
      const result = await requestAede<{ token?: string }>(
        path(held.target.username) + (id ? `/${encodeURIComponent(id)}` : ""),
        {},
        id ? "DELETE" : "POST",
        id ? null : { label: label().trim() },
        source,
        owner,
      );
      if (!props.current() || scope() !== held) return;
      setRevoke("");
      if (result?.token) {
        setLabel("");
        setIssued({ scope: held, secret: result.token });
      }
      void keys.refetchAfterWrite();
    } catch (error) {
      if (props.current() && scope() === held) setFailure(String(error));
    } finally {
      setBusy(false);
    }
  }
  function copy(value: string) {
    const held = scope();
    void copyText(Promise.resolve(value)).catch((error) => {
      if (props.current() && scope() === held) setFailure(String(error));
    });
  }
  return (
    <Show when={isNative()}>
      <details
        class="subsonic-access"
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
          if (!event.currentTarget.open) {
            setIssued(undefined);
            setRevoke("");
            setFailure("");
          }
        }}
      >
        <summary>{t("Accès Subsonic")}</summary>
        <div class="subsonic-body">
          <p class="muted">
            {t(
              "Créez une clé par application pour accéder à cette bibliothèque depuis un client Subsonic.",
            )}
          </p>
          <div class="subsonic-actions">
            <p>
              {t("Adresse du serveur")} · <code>{owner.server}</code>
            </p>
            <ActionButton onClick={() => copy(owner.server)}>{t("Copier l’adresse")}</ActionButton>
          </div>
          <Show when={props.accounts.length}>
            <ChoiceSelect
              label={t("Compte Subsonic")}
              value={account()?.username ?? ""}
              disabled={busy()}
              options={options()}
              onChange={(value) => {
                setIssued(undefined);
                setRevoke("");
                setFailure("");
                setLabel("");
                select(value);
              }}
            />
          </Show>
          <Show
            when={account()}
            fallback={
              <p class="muted">
                {props.accounts.length
                  ? t("Sélectionnez un compte Subsonic.")
                  : t("Créez un compte Aède pour le client Subsonic.")}
              </p>
            }
          >
            <Show when={keys.loading()}>
              <p role="status">{t("Chargement des clés…")}</p>
            </Show>
            <Feedback error persistent message={failure() || keys.error()} />
            <Show when={keys.current()}>
              <Show when={keys.current()?.length}>
                <ul class="subsonic-keys">
                  <For each={keys.current()}>
                    {(key) => (
                      <li class="subsonic-actions">
                        <span>{key.label}</span>
                        <div class="subsonic-actions">
                          <Show
                            when={revoke() === key.id}
                            fallback={
                              <ActionButton disabled={busy()} onClick={() => setRevoke(key.id)}>
                                {t("Révoquer")}
                              </ActionButton>
                            }
                          >
                            <ActionButton disabled={busy()} onClick={() => void change(key.id)}>
                              {t("Confirmer la révocation")}
                            </ActionButton>
                            <ActionButton disabled={busy()} onClick={() => setRevoke("")}>
                              {t("Annuler")}
                            </ActionButton>
                          </Show>
                        </div>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
              <form
                class="subsonic-actions"
                onSubmit={(event) => {
                  event.preventDefault();
                  void change();
                }}
              >
                <label>
                  {t("Nom de l’application")}{" "}
                  <input
                    required
                    maxLength={128}
                    value={label()}
                    onInput={(event) => setLabel(event.currentTarget.value)}
                  />
                </label>
                <ActionButton
                  type="submit"
                  disabled={busy() || !account()?.enabled || !label().trim()}
                >
                  {t("Créer une clé")}
                </ActionButton>
              </form>
            </Show>
            <Show when={token()}>
              {(secret) => (
                <div class="subsonic-issued">
                  <p>{t("Copiez cette clé maintenant. Elle ne sera plus affichée.")}</p>
                  <div class="subsonic-actions">
                    <input readOnly value={secret()} aria-label={t("Clé Subsonic")} />
                    <ActionButton onClick={() => copy(secret())}>{t("Copier la clé")}</ActionButton>
                    <ActionButton onClick={() => setIssued(undefined)}>{t("Fermer")}</ActionButton>
                  </div>
                </div>
              )}
            </Show>
          </Show>
        </div>
      </details>
    </Show>
  );
}
