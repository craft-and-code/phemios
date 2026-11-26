import { createMemo, createResource, createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { isNative, localStatus } from "../platform/desktop";
import { createCurrentAccountAvatar } from "./current-account-avatar";
import { createAccountList } from "../library/account-list";
import { readKnownLogins, rememberLogin, loginKey, type KnownLogin } from "../library/known-logins";
import { readLoginPreference } from "../library/login-preference";
import type { SourceId } from "../library/sources";
import { AccountSwitchView, SidebarAccountButton } from "./AccountSwitchView";
/** Known login labels are local; only an administrator can enumerate its own engine's accounts. */
export function SidebarAccountMenu() {
  const library = useLibrary(),
    avatar = createCurrentAccountAvatar(library);
  const [open, setOpen] = createSignal(false),
    [source, setSource] = createSignal<SourceId>(library.source()),
    [server, setServer] = createSignal("http://127.0.0.1:3412"),
    [username, setUsername] = createSignal(""),
    [password, setPassword] = createSignal(""),
    [pending, setPending] = createSignal<"login" | "logout" | "local">(),
    [error, setError] = createSignal(""),
    [known, setKnown] = createSignal<KnownLogin[]>([]);
  const owner = () => (source() === "local" ? library.localSession() : library.serverSession());
  const accounts = createAccountList(() => (open() ? owner() : undefined), source);
  const [status] = createResource(
    () => open() && isNative(),
    async () => localStatus(),
  );
  const canStartManaged = () =>
    source() === "local" &&
    !owner() &&
    !status.loading &&
    !status.error &&
    !!status() &&
    !status()?.interactive_login;
  const choices = createMemo(() => {
    const rows = known().filter((row) => row.source === source());
    const current = owner();
    if (current?.account.username !== "phemios-local" && current)
      rows.push({
        source: source(),
        server: source() === "local" ? "local" : current.server,
        username: current.account.username,
      });
    for (const account of accounts
      .values()
      .filter((row) => row.enabled && row.username !== "phemios-local"))
      rows.push({
        source: source(),
        server: source() === "local" ? "local" : (current?.server ?? server()),
        username: account.username,
      });
    return [...new Map(rows.map((row) => [loginKey(row), row])).values()];
  });
  const selected = () =>
    choices().find(
      (row) => row.username === username() && (source() === "local" || row.server === server()),
    );
  const needsAdministrator = () =>
    source() === "local" &&
    owner()?.account.username === "phemios-local" &&
    !status.error &&
    !status()?.interactive_login &&
    !accounts.loading() &&
    !accounts
      .values()
      .some((row) => row.enabled && row.role === "admin" && row.username !== "phemios-local");
  function show() {
    setError("");
    setPassword("");
    setUsername("");
    const local = library.localSession(),
      remote = library.serverSession();
    if (local && remote) setSource(library.source());
    else setSource(local || (isNative() && !remote) ? "local" : "server");
    try {
      setKnown(readKnownLogins(localStorage));
      const old = readLoginPreference(localStorage);
      if (old) setServer(old.server);
    } catch (failure) {
      setError(String(failure));
    }
    if (remote) setServer(remote.server);
    setOpen(true);
  }
  async function submit() {
    if (pending() || library.busy() || accounts.loading() || status.loading || needsAdministrator())
      return;
    const target = source(),
      address = server(),
      name = username().trim(),
      secret = password(),
      previous = library.session(),
      previousSource = library.source();
    setPassword("");
    setPending("login");
    setError("");
    try {
      await library.switchAccount(target, address, name, secret);
      if (previous && previous.account.username !== "phemios-local")
        rememberLogin(localStorage, {
          source: previousSource,
          server: previousSource === "local" ? "local" : previous.server,
          username: previous.account.username,
        });
      rememberLogin(localStorage, {
        source: target,
        server: target === "local" ? "local" : address,
        username: name,
      });
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(undefined);
    }
  }
  async function changeSession(action: "logout" | "local") {
    if (pending() || library.busy()) return;
    const target = source();
    if (action === "logout" ? !owner() : !canStartManaged()) return;
    setPassword("");
    setError("");
    setPending(action);
    try {
      if (action === "local") {
        await library.enableLocal();
        if (library.localSession()) library.chooseSource("local");
      } else if (target === "local") await library.disableLocal();
      else await library.disconnect();
      setError(library.error());
      if (!library.error()) setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(undefined);
    }
  }
  return (
    <>
      <SidebarAccountButton
        name={avatar.name()}
        username={library.session()?.account.username ?? ""}
        avatarUrl={avatar.profile()?.avatarUrl}
        avatarInstrument={avatar.profile()?.avatarInstrument}
        identity={avatar.profile()?.identity ?? avatar.identity()}
        busy={library.busy()}
        onOpen={show}
      />
      <Show when={open()}>
        <AccountSwitchView
          source={source()}
          local={isNative()}
          options={choices().map((row) => ({
            value: loginKey(row),
            label: row.source === "server" ? `${row.username} · ${row.server}` : row.username,
          }))}
          selected={selected() ? loginKey(selected()!) : ""}
          username={username()}
          server={server()}
          password={password()}
          pending={pending()}
          blocked={
            library.busy() ||
            accounts.loading() ||
            needsAdministrator() ||
            (source() === "local" && status.loading)
          }
          needsAdministrator={needsAdministrator()}
          error={error() || accounts.error() || (status.error ? String(status.error) : "")}
          onSource={(value) => {
            setSource(value);
            setUsername("");
            setPassword("");
            setError("");
          }}
          onSelect={(value) => {
            const row = choices().find((row) => loginKey(row) === value);
            setUsername(row?.username ?? "");
            if (row?.source === "server") setServer(row.server);
            setPassword("");
          }}
          onUsername={(value) => {
            setUsername(value);
            setPassword("");
          }}
          onServer={(value) => {
            setServer(value);
            setPassword("");
          }}
          onPassword={setPassword}
          onSubmit={() => void submit()}
          onDisconnect={owner() ? () => void changeSession("logout") : undefined}
          onManagedLogin={canStartManaged() ? () => void changeSession("local") : undefined}
          onClose={() => {
            if (!pending()) {
              setPassword("");
              setOpen(false);
            }
          }}
          onManage={() => {
            setPassword("");
            setOpen(false);
            location.hash = "#/settings/accounts";
          }}
        />
      </Show>
    </>
  );
}
