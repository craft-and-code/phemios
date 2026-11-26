import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { DiscogsTokenField } from "../../../src/components/DiscogsTokenField";
const meta = {
  title: "Settings/DiscogsToken",
  args: { supported: true, busy: false },
  render: (args) => {
    const [value, setValue] = createSignal(""),
      [configured, setConfigured] = createSignal(false);
    return (
      <section class="settings-page">
        <div class="settings-card">
          <h2>Sources externes</h2>
          <DiscogsTokenField
            value={value()}
            configured={configured()}
            supported={args.supported}
            disabled={false}
            busy={args.busy}
            removable={configured()}
            onInput={setValue}
            onSave={(remove) => {
              setValue("");
              setConfigured(!remove);
            }}
          />
        </div>
      </section>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Lifecycle: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const save = c.getByRole("button", { name: "Enregistrer" }),
      remove = c.getByRole("button", { name: "Supprimer la clé" });
    expect(c.getByText(/Consumer Key/)).toBeVisible();
    expect(c.getByText(/Generate new token/)).toBeVisible();
    expect(save).toBeDisabled();
    expect(remove).toBeDisabled();
    await userEvent.type(c.getByLabelText("Discogs · absente"), "fictional-token-only");
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(c.getByLabelText("Discogs · configurée")).toBeDisabled();
    expect(c.getByLabelText("Discogs · configurée")).toHaveValue("");
    expect(remove).toBeEnabled();
    expect(save).toBeDisabled();
    await userEvent.click(remove);
    expect(c.getByLabelText("Discogs · absente")).toBeEnabled();
    expect(save).toBeDisabled();
    expect(remove).toBeDisabled();
    expect(c.getByRole("link", { name: "Obtenir un jeton Discogs" })).toHaveAttribute(
      "href",
      "https://www.discogs.com/settings/developers",
    );
    const controls = canvasElement.querySelector(".api-key-controls")!.getBoundingClientRect();
    for (const element of canvasElement.querySelectorAll(".api-key-controls > *")) {
      const r = element.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(controls.left);
      expect(r.right).toBeLessThanOrEqual(controls.right + 1);
    }
    canvasElement.dataset.discogsTokenChecked = "passed";
  },
};
export const OldHost: Story = {
  args: { supported: false },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByLabelText("Discogs · absente")).toBeDisabled();
    expect(c.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    expect(c.getByText(/Mettez à jour puis redémarrez Phémios/)).toBeVisible();
    canvasElement.dataset.discogsTokenChecked = "passed";
  },
};
export const Saving: Story = { args: { busy: true } };
