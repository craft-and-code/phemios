import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AccountRoleControl } from "../../../src/components/AccountRoleControl";
function Demo(props: { refused?: boolean; busy?: boolean }) {
  const [role, setRole] = createSignal("user"),
    [confirming, setConfirming] = createSignal(false),
    [error, setError] = createSignal(""),
    [writes, setWrites] = createSignal(0);
  return (
    <div class="settings-card settings-accounts">
      <h2>Comptes Aède</h2>
      <div class="account-row">
        <strong>Camille — compte avec un nom long</strong>
        <AccountRoleControl
          username="Camille — compte avec un nom long"
          role={role()}
          disabled={false}
          confirming={confirming()}
          busy={props.busy ?? false}
          error={error()}
          onRole={setRole}
          onOpen={() => {
            setError("");
            setConfirming(true);
          }}
          onCancel={() => {
            setError("");
            setConfirming(false);
          }}
          onConfirm={() => {
            setWrites(writes() + 1);
            if (props.refused) setError("Les règles ont changé. Actualisez le compte.");
            else {
              setRole("admin");
              setConfirming(false);
            }
          }}
        />
      </div>
      <output aria-label="Promotions confirmées">{writes()}</output>
    </div>
  );
}
export default { title: "Accounts/Promotion", component: Demo } satisfies Meta<typeof Demo>;
type Story = StoryObj<typeof Demo>;
async function open(canvasElement: HTMLElement) {
  const c = within(canvasElement);
  await userEvent.click(c.getByRole("combobox", { name: "Rôle" }));
  await userEvent.click(within(document.body).getByRole("option", { name: "Administrateur" }));
  return within(
    await within(document.body).findByRole("alertdialog", {
      name: "Passer Camille — compte avec un nom long en administrateur ?",
    }),
  );
}
export const Confirmation: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      d = await open(canvasElement);
    expect(d.getByRole("button", { name: "Annuler" })).toHaveFocus();
    expect(c.getByLabelText("Promotions confirmées")).toHaveTextContent("0");
    expect(c.getByRole("combobox", { name: "Rôle" })).toHaveTextContent("Utilisateur");
    await userEvent.click(d.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(within(document.body).queryByRole("alertdialog")).toBeNull());
    expect(c.getByRole("combobox", { name: "Rôle" })).toHaveFocus();
    expect(c.getByRole("combobox", { name: "Rôle" })).toHaveTextContent("Utilisateur");
    const next = await open(canvasElement);
    const dialog = within(document.body).getByRole("alertdialog");
    expect(dialog.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    expect(dialog.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
    await userEvent.click(next.getByRole("button", { name: "Passer administrateur" }));
    await waitFor(() => expect(within(document.body).queryByRole("alertdialog")).toBeNull());
    expect(c.getByRole("combobox", { name: "Rôle" })).toHaveTextContent("Administrateur");
    expect(c.getByLabelText("Promotions confirmées")).toHaveTextContent("1");
    canvasElement.dataset.promotionChecked = "passed";
  },
};
export const Refused: Story = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const d = await open(canvasElement);
    await userEvent.click(d.getByRole("button", { name: "Passer administrateur" }));
    expect(d.getByRole("alert")).toHaveTextContent("Les règles ont changé");
    expect(within(canvasElement).getByRole("combobox", { name: "Rôle" })).toHaveTextContent(
      "Utilisateur",
    );
  },
};
export const Dialog: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);
  },
};
