import { HomeSignInView } from "../../../src/components/HomeSignInView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { HomeDashboardView } from "../../../src/components/HomeDashboardView";
import { AccountSwitchView } from "../../../src/components/AccountSwitchView";
import { emptyHomeData } from "../../../src/home/projection";
function Demo(props: {
  connected?: boolean;
  narrow?: boolean;
  hiddenProfile?: boolean;
  cold?: boolean;
  withClock?: boolean;
}) {
  const [connected, setConnected] = createSignal(props.connected ?? false),
    [open, setOpen] = createSignal(false);
  const [name, setName] = createSignal(""),
    [password, setPassword] = createSignal("");
  return (
    <div
      style={{
        width: props.narrow ? "350px" : "1050px",
        "max-width": "100%",
      }}
    >
      <Show
        when={!props.cold || connected()}
        fallback={<HomeSignInView ready opened={open()} onConnect={() => setOpen(true)} />}
      >
        <HomeDashboardView
          identity="fictional"
          profile={{ name: connected() ? "Camille Laurent" : "", subtitle: "Local" }}
          account={{
            connected: connected(),
            busy: false,
            onConnect: () => setOpen(true),
            onDisconnect: () => setConnected(false),
          }}
          layout={[
            { id: "profile", visible: !props.hiddenProfile },
            ...(props.withClock ? [{ id: "clock" as const, visible: true }] : []),
          ]}
          sleepTimer={
            props.withClock
              ? {
                  phase: "idle",
                  remainingMs: 0,
                  error: "",
                  onStart: () => true,
                  onCancel: () => {},
                }
              : undefined
          }
          limits={{ albums: 5, artists: 5, tracks: 5 }}
          data={emptyHomeData()}
          onLayoutChange={() => {}}
          onLimitsChange={() => {}}
          onOpen={() => {}}
          onAvatarFile={() => {}}
          onAvatarUrl={() => false}
          onAvatarInstrument={() => false}
          onAvatarClear={() => false}
          onWeatherConfigure={() => {}}
        />
      </Show>
      <Show when={open()}>
        <AccountSwitchView
          connecting={!connected()}
          source="local"
          local
          options={[]}
          selected=""
          username={name()}
          server=""
          password={password()}
          blocked={false}
          needsAdministrator={false}
          error=""
          onSource={() => {}}
          onSelect={() => {}}
          onUsername={setName}
          onServer={() => {}}
          onPassword={setPassword}
          onSubmit={() => {
            setConnected(true);
            setPassword("");
            setOpen(false);
          }}
          onClose={() => {
            setPassword("");
            setOpen(false);
          }}
          onManage={() => setOpen(false)}
        />
      </Show>
    </div>
  );
}
function expectProfileAccountLayout(canvas: HTMLElement) {
  const c = within(canvas);
  const name = c.getByRole("heading", { name: "Camille Laurent" }).getBoundingClientRect();
  const local = c.getByText("Local", { exact: true }).getBoundingClientRect();
  expect(c.queryByRole("button", { name: "Changer de compte" })).toBeNull();
  const logout = c.getByRole("button", { name: "Se déconnecter" });
  const header = logout.closest("header");
  expect(header).not.toBeNull();
  expect(Math.abs(local.left - name.left)).toBeLessThan(2);
  expect(local.top).toBeGreaterThanOrEqual(name.bottom);
  const b = logout.getBoundingClientRect();
  expect(b.top).toBeLessThan(name.top);
}
const meta = { title: "Home/AccountAccess", component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LoginAndLogout: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const login = c.getByRole("button", { name: "Connexion" });
    expect(c.queryByRole("button", { name: "Au hasard" })).toBeNull();
    expect(c.queryByRole("button", { name: "Personnaliser" })).toBeNull();
    expect(c.queryByRole("region", { name: "À écouter plus tard" })).toBeNull();
    expect(c.queryByRole("button", { name: "Changer de compte" })).toBeNull();
    await userEvent.click(login);
    const d = within(within(document.body).getByRole("dialog"));
    await userEvent.type(d.getByLabelText("Identifiant"), "camille");
    await userEvent.type(d.getByLabelText("Mot de passe"), "fictional-only");
    await userEvent.click(d.getByRole("button", { name: "Se connecter" }));
    await waitFor(() => expect(c.getByRole("button", { name: "Se déconnecter" })).toBeVisible());
    const logout = c.getByRole("button", { name: "Se déconnecter" });
    expectProfileAccountLayout(canvasElement);
    expect(logout.getBoundingClientRect().width).toBeGreaterThanOrEqual(28);
    await userEvent.click(logout);
    expect(c.getByRole("button", { name: "Connexion" })).toBeVisible();
  },
};
export const Connected: Story = {
  args: { connected: true },
  play: async ({ canvasElement }) => expectProfileAccountLayout(canvasElement),
};
export const Narrow: Story = {
  args: { connected: true, narrow: true },
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector<HTMLElement>('[data-home-widget="profile"]')!;
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
    expectProfileAccountLayout(canvasElement);
    expect(within(card).getByRole("button", { name: "Se déconnecter" })).toBeVisible();
  },
};

export const HiddenProfileWhileSignedOut: Story = {
  args: { hiddenProfile: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const login = c.getByRole("button", { name: "Connexion" });
    expect(login).toBeVisible();
    expect(c.queryByText("Widget masqué")).toBeNull();
    await userEvent.click(login);
    expect(within(document.body).getByRole("dialog")).toBeVisible();
    await userEvent.click(within(document.body).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    expect(login).toHaveFocus();
  },
};

export const ColdStart: Story = {
  args: { cold: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      body = within(document.body);
    const dialog = await body.findByRole("dialog", { name: "Connexion" });
    const d = within(dialog);
    expect(canvasElement.querySelector("[data-home-widget]")).toBeNull();
    expect(d.getByLabelText("Identifiant")).toHaveFocus();
    const bounds = dialog.getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
    expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    await userEvent.type(d.getByLabelText("Identifiant"), "camille");
    await userEvent.type(d.getByLabelText("Mot de passe"), "fictional-only");
    await userEvent.click(d.getByRole("button", { name: "Se connecter" }));
    await waitFor(() => expect(c.getByRole("button", { name: "Se déconnecter" })).toBeVisible());
    expect(body.queryByRole("dialog")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(body.getByRole("dialog", { name: "Connexion" })).toBeVisible());
    await userEvent.click(body.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    expect(canvasElement.querySelector("[data-home-widget]")).toBeNull();
    const login = c.getByRole("button", { name: "Connexion" });
    await userEvent.click(login);
    expect(body.getByRole("dialog", { name: "Connexion" })).toBeVisible();
    // Synthetic keys do not trigger the browser's native dialog cancellation.
    body.getByRole("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    expect(login).toHaveFocus();
    canvasElement.dataset.anonymousCancelChecked = "passed";
  },
};

export const ColdStartNarrow: Story = {
  args: { cold: true, narrow: true },
  play: ColdStart.play!,
};

export const HeaderAlignment: Story = {
  args: { connected: true, withClock: true },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    const logout = c.getByRole("button", { name: "Se déconnecter" }),
      sleep = c.getByRole("button", { name: "Minuterie de veille" });
    const inset = (button: HTMLElement) => {
      const card = button.closest(".home-widget")!.getBoundingClientRect(),
        b = button.getBoundingClientRect();
      return { top: b.top - card.top, right: card.right - b.right };
    };
    const a = inset(logout),
      b = inset(sleep);
    expect(a.top).toBeCloseTo(b.top);
    expect(a.right).toBeCloseTo(b.right);
  },
};
export const NarrowHeaderAlignment: Story = {
  ...HeaderAlignment,
  args: { connected: true, withClock: true, narrow: true },
};
