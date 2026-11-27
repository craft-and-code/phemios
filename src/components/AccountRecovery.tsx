import { createAccountConnection } from "./account-connection";
import { PasswordInput } from "./PasswordInput";
import { createEffect, on, createSignal, Show } from "solid-js";
import { AccountAccessState } from "./AccountAccessState";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { useLibrary } from "../library/context";
import { errorMessage } from "../library/aede-availability";
import type { SourceId } from "../library/sources";
import { t } from "../i18n";
/** Reauthenticate the captured source or open the existing account dialog when signed out. */
export function AccountRecovery(props: { source: SourceId; error?: string; pending?: boolean }) {
  const library = useLibrary();
  const connection = createAccountConnection();
  const [password, setPassword] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [failure, setFailure] = createSignal("");
  const owner = () => (props.source === "local" ? library.localSession() : library.serverSession());
  createEffect(on(owner, () => setPassword("")));
  createEffect(
    on(
      () => props.source,
      () => setFailure(""),
    ),
  );
  async function recover() {
    const source = props.source,
      held = owner();
    if (
      busy() ||
      library.busy() ||
      ((source === "server" || held?.account.username !== "phemios-local") &&
        (!held || !password()))
    )
      return;
    const secret = password();
    setPassword("");
    setBusy(true);
    setFailure("");
    try {
      if (source === "local" && held?.account.username !== "phemios-local")
        await library.switchAccount(
          source,
          held?.server ?? "",
          held?.account.username ?? "",
          secret,
        );
      else if (source === "local") await library.enableLocal();
      else if (held) await library.connect(held.server, held.account.username, secret);
      if (props.source === source) await library.parental.refresh(source);
    } catch (failure) {
      if (props.source === source) setFailure(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <connection.Dialog />
      <AccountAccessState
        restoring={library.restoringSessions()}
        error={props.error ?? ""}
        pending={props.pending ?? false}
        anonymous={!owner()}
        onConnect={() => connection.open(props.source)}
      />
      <Show when={!library.restoringSessions() && owner() && (props.error || !props.pending)}>
        <form
          class="account-recovery"
          onSubmit={(event) => {
            event.preventDefault();
            void recover();
          }}
        >
          <Show
            when={
              (props.source === "server" || owner()?.account.username !== "phemios-local") &&
              owner()
            }
          >
            <PasswordInput
              label={t("Mot de passe de {0}", owner()?.account.username ?? "")}
              name="password"
              autocomplete="current-password"
              value={password()}
              disabled={busy()}
              onInput={(event) => setPassword(event.currentTarget.value)}
            />
          </Show>
          <Show when={props.source === "local" || owner()}>
            <ActionButton
              type="submit"
              icon="lock"
              busy={busy()}
              disabled={
                library.busy() ||
                ((props.source === "server" || owner()?.account.username !== "phemios-local") &&
                  !password())
              }
            >
              {t("Rétablir la connexion")}
            </ActionButton>
          </Show>
          <Feedback error message={failure() || library.error()} />
        </form>
      </Show>
    </>
  );
}
