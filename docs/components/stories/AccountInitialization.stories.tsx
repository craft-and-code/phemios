import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AccountDisplayNameForm } from "../../../src/components/AccountDisplayNameForm";
function Demo(props: { refused?: boolean }) {
  const [initialized, setInitialized] = createSignal(false);
  return (
    <div class="settings-card settings-accounts">
      <h2>Comptes Aède</h2>
      <Show
        when={!initialized()}
        fallback={
          <p role="status">Compte administrateur initialisé · propriétaire local conservé</p>
        }
      >
        <AccountDisplayNameForm
          value=""
          save={async () => {}}
          disabled={false}
          initialize={async () => {
            if (props.refused) throw new Error("Cet identifiant est déjà utilisé.");
            setInitialized(true);
          }}
        />
      </Show>
    </div>
  );
}
export default { title: "Accounts/Initialization", component: Demo } satisfies Meta<typeof Demo>;
type Story = StoryObj<typeof Demo>;
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const name = c.getByLabelText("Nom affiché"),
      password = c.getByLabelText("Mot de passe");
    expect(c.getAllByRole("form")).toHaveLength(1);
    expect(c.queryByRole("heading", { name: "Initialiser mon compte administrateur" })).toBeNull();
    const left = name.getBoundingClientRect(),
      right = password.getBoundingClientRect();
    if (window.innerWidth >= 700) {
      expect(Math.abs(left.top - right.top)).toBeLessThan(1);
      expect(right.left - left.right).toBeGreaterThanOrEqual(10);
    }
    const eye = c.getByRole("button", { name: "Afficher le mot de passe" }).getBoundingClientRect();
    expect(eye.left).toBeGreaterThan(right.left);
    expect(eye.right).toBeLessThanOrEqual(right.right);
    expect(eye.top).toBeGreaterThanOrEqual(right.top);
    expect(eye.bottom).toBeLessThanOrEqual(right.bottom);
    const button = c.getByRole("button", { name: "Initialiser le compte" }).getBoundingClientRect();
    expect(button.top).toBeGreaterThanOrEqual(right.bottom);
    expect(button.right).toBeLessThanOrEqual(c.getByRole("form").getBoundingClientRect().right);
  },
};
export const Initialize: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const username = c.getByLabelText("Nom affiché"),
      password = c.getByLabelText("Mot de passe");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(password).toHaveAccessibleName("Mot de passe");
    await userEvent.type(username, "operator");
    await userEvent.type(password, "fictional personal passphrase");
    await userEvent.click(c.getByRole("button", { name: "Afficher le mot de passe" }));
    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveAccessibleName("Mot de passe");
    await userEvent.click(c.getByRole("button", { name: "Masquer le mot de passe" }));
    expect(password).toHaveAttribute("type", "password");
    await userEvent.click(c.getByRole("button", { name: "Initialiser le compte" }));
    await waitFor(() =>
      expect(c.getByRole("status")).toHaveTextContent("propriétaire local conservé"),
    );
  },
};
export const Refused: Story = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(c.getByLabelText("Nom affiché"), "operator");
    await userEvent.type(c.getByLabelText("Mot de passe"), "fictional personal passphrase");
    await userEvent.click(c.getByRole("button", { name: "Initialiser le compte" }));
    await waitFor(() =>
      expect(c.getByRole("alert")).toHaveTextContent("Cet identifiant est déjà utilisé."),
    );
    expect(c.getByLabelText("Mot de passe")).toHaveValue("");
    expect(c.getByRole("button", { name: "Initialiser le compte" })).toBeEnabled();
  },
};
