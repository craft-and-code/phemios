import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show, For } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AccountSwitchView, SidebarAccountButton } from "../../../src/components/AccountSwitchView";
import { AccountAccessState } from "../../../src/components/AccountAccessState";
import type { SourceId } from "../../../src/library/sources";
function Demo(props: { busy?: boolean; needsAdministrator?: boolean; managed?: boolean }) {
  const [open, setOpen] = createSignal(false),
    [source, setSource] = createSignal<SourceId>("local"),
    [selected, setSelected] = createSignal(""),
    [username, setUsername] = createSignal(""),
    [password, setPassword] = createSignal(""),
    [server, setServer] = createSignal("https://music.example.invalid"),
    [submitted, setSubmitted] = createSignal(0),
    [signedIn, setSignedIn] = createSignal(true);
  return (
    <div
      style={{
        display: "grid",
        "grid-template-columns": "240px minmax(0,1fr)",
        height: "680px",
        "max-height": "calc(100dvh - 40px)",
      }}
    >
      <aside class="sidebar" aria-label="Navigation principale">
        <nav>
          <For each={Array.from({ length: 30 }, (_, i) => `Menu ${i + 1}`)}>
            {(label) => (
              <a href="#" onClick={(e) => e.preventDefault()}>
                {label}
              </a>
            )}
          </For>
        </nav>
        <div class="connection">Bibliothèque locale</div>
        <SidebarAccountButton
          name="Camille Laurent · un nom de compte très long"
          username={props.managed ? (signedIn() ? "phemios-local" : "") : "camille"}
          busy={false}
          onOpen={() => setOpen(true)}
        />
      </aside>
      <div>
        <Show when={props.managed && signedIn()}>
          <AccountAccessState error="Session expirée." pending={false} />
        </Show>
        <output aria-label="Connexions simulées">{submitted()}</output>
      </div>
      <Show when={open()}>
        <AccountSwitchView
          source={source()}
          local
          options={[
            { value: "camille", label: "Camille" },
            { value: "morgan", label: "Morgan" },
          ]}
          selected={selected()}
          username={username()}
          server={server()}
          password={password()}
          pending={props.busy ? "login" : undefined}
          onDisconnect={
            props.managed && signedIn()
              ? () => {
                  setSignedIn(false);
                  setPassword("");
                  setOpen(false);
                }
              : undefined
          }
          onManagedLogin={
            props.managed && !signedIn()
              ? () => {
                  setSignedIn(true);
                  setOpen(false);
                }
              : undefined
          }
          blocked={props.needsAdministrator ?? false}
          needsAdministrator={props.needsAdministrator ?? false}
          error=""
          onSource={setSource}
          onSelect={(value) => {
            setSelected(value);
            setUsername(value);
            setPassword("");
          }}
          onUsername={setUsername}
          onServer={setServer}
          onPassword={setPassword}
          onSubmit={() => {
            setPassword("");
            setSubmitted((n) => n + 1);
            setOpen(false);
          }}
          onClose={() => {
            setPassword("");
            setOpen(false);
          }}
          onManage={() => {
            setPassword("");
            setOpen(false);
          }}
        />
      </Show>
    </div>
  );
}
const meta = { title: "Settings/AccountSwitch", component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SwitchAccount: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      trigger = c.getByRole("button", { name: /Camille Laurent/ });
    const sidebar = canvasElement.querySelector(".sidebar")!,
      nav = sidebar.querySelector("nav")!;
    expect(trigger.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      sidebar.getBoundingClientRect().bottom,
    );
    expect(nav.scrollHeight).toBeGreaterThan(nav.clientHeight);
    await userEvent.click(trigger);
    const dialog = within(document.body).getByRole("dialog"),
      d = within(dialog);
    const manage = d.getByRole("button", { name: "Gérer les comptes" }).getBoundingClientRect(),
      cancel = d.getByRole("button", { name: "Annuler" }).getBoundingClientRect(),
      form = dialog.querySelector("form")!.getBoundingClientRect();
    expect(manage.left).toBeCloseTo(form.left, 0);
    expect(manage.top + manage.height / 2).toBeCloseTo(cancel.top + cancel.height / 2, 0);
    expect(manage.right).toBeLessThan(cancel.left);
    expect(d.getByRole("button", { name: "Se connecter" })).toBeDisabled();
    await userEvent.click(d.getByRole("combobox", { name: "Comptes disponibles" }));
    await userEvent.click(within(document.body).getByRole("option", { name: "Morgan" }));
    await userEvent.type(d.getByLabelText("Mot de passe"), "fictional-test-only");
    await userEvent.click(d.getByRole("button", { name: "Se connecter" }));
    await waitFor(() => expect(document.querySelector("dialog")).toBeNull());
    expect(c.getByLabelText("Connexions simulées")).toHaveTextContent("1");
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    expect(within(document.body).getByLabelText("Mot de passe")).toHaveValue("");
    await userEvent.click(within(document.body).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    canvasElement.dataset.accountSwitchChecked = "passed";
  },
};
export const Dialog: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /Camille Laurent/ }));
  },
};
export const AdministratorRequired: Story = { ...Dialog, args: { needsAdministrator: true } };
export const Connecting: Story = { ...Dialog, args: { busy: true } };

export const LockedManagedAccount: Story = {
  args: { managed: true, needsAdministrator: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      trigger = c.getByRole("button", { name: /Camille Laurent/ });
    expect(c.getByText("Session expirée.")).toBeVisible();
    await userEvent.click(trigger);
    const d = within(document.body).getByRole("dialog");
    expect(within(d).getByLabelText("Identifiant")).toHaveFocus();
    expect(within(d).getByRole("button", { name: /^Se connecter$/ })).toBeDisabled();
    await userEvent.click(within(d).getByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(c.queryByText("Session expirée.")).toBeNull();
    await userEvent.click(trigger);
    const reconnect = within(within(document.body).getByRole("dialog"));
    expect(reconnect.queryByRole("button", { name: "Se déconnecter" })).toBeNull();
    await userEvent.click(reconnect.getByRole("button", { name: "Se connecter au compte local" }));
    await waitFor(() => expect(trigger).toHaveTextContent("phemios-local"));
    canvasElement.dataset.accountManagedChecked = "passed";
  },
};
