import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { AccountDisplayNameForm } from "../../../src/components/AccountDisplayNameForm";

const meta = {
  title: "Settings/AccountDisplayName",
  component: AccountDisplayNameForm,
  args: { value: "", save: async () => {} },
} satisfies Meta<typeof AccountDisplayNameForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SaveAndReset: Story = {
  render: () => {
    const [name, setName] = createSignal("");
    return (
      <div class="settings-card settings-accounts" style={{ "max-width": "340px" }}>
        <p class="active-account">Compte actif : {name() || "Compte local"} · admin</p>
        <AccountDisplayNameForm value={name()} save={async (value) => void setName(value.trim())} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvas.getByRole("form", { name: "Personnaliser le compte local" });
    const input = canvas.getByRole("textbox", { name: "Nom affiché" });
    const save = canvas.getByRole("button", { name: "Enregistrer" });
    await userEvent.click(input);
    await userEvent.type(input, "Élodie{Enter}");
    await expect(await canvas.findByText("Compte actif : Élodie · admin")).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent("Nom affiché enregistré.");
    for (const control of [input, save]) {
      await expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(
        form.getBoundingClientRect().right,
      );
    }
    await userEvent.clear(input);
    await userEvent.click(save);
    await expect(await canvas.findByText("Compte actif : Compte local · admin")).toBeVisible();
  },
};
