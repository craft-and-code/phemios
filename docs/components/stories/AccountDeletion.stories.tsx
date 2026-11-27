import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AccountDeleteView, ManagedAccountHelp } from "../../../src/components/AccountDeleteView";
function Demo(props: { disabled?: boolean; refused?: boolean }) {
  const [confirming, setConfirming] = createSignal(false),
    [error, setError] = createSignal(""),
    [removed, setRemoved] = createSignal(false);
  return (
    <div class="settings-card settings-accounts">
      <h2>Comptes Aède</h2>
      <ManagedAccountHelp />
      <div class="settings-actions">
        <AccountDeleteView
          username="camille"
          disabled={props.disabled ?? false}
          confirming={confirming()}
          busy={false}
          error={error()}
          onOpen={() => {
            setError("");
            setConfirming(true);
          }}
          onCancel={() => {
            setError("");
            setConfirming(false);
          }}
          onConfirm={() => {
            if (props.refused) setError("Compte modifié. Rechargez la liste.");
            else {
              setRemoved(true);
              setConfirming(false);
            }
          }}
        />
      </div>
      <output aria-label="Compte supprimé">{String(removed())}</output>
    </div>
  );
}
export default { title: "Accounts/Deletion", component: Demo } satisfies Meta<typeof Demo>;
type Story = StoryObj<typeof Demo>;
export const Confirmation: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      page = within(document.body);
    const trigger = c.getByRole("button", { name: "Supprimer le compte" });
    await userEvent.click(trigger);
    let dialog = await page.findByRole("alertdialog", { name: "Supprimer le compte camille ?" });
    expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(page.queryByRole("alertdialog")).toBeNull());
    expect(trigger).toHaveFocus();
    expect(c.getByLabelText("Compte supprimé")).toHaveTextContent("false");
    await userEvent.click(trigger);
    dialog = await page.findByRole("alertdialog");
    expect(dialog.getBoundingClientRect().width).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer le compte" }));
    expect(c.getByLabelText("Compte supprimé")).toHaveTextContent("true");
  },
};
export const Refused: Story = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Supprimer le compte" }),
    );
    const dialog = await within(document.body).findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer le compte" }));
    expect(within(dialog).getByText("Compte modifié. Rechargez la liste.")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Supprimer le compte" })).toBeEnabled();
  },
};
export const Protected: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    expect(
      within(canvasElement).getByRole("button", { name: "Supprimer le compte" }),
    ).toBeDisabled();
  },
};
