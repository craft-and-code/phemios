import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { CollectionModeView } from "../../../src/components/CollectionModeView";
const meta = {
  title: "Collections/Mode",
  component: CollectionModeView,
  args: {
    name: "Northern Lights",
    kind: "smart",
    canRestore: false,
    editing: true,
    disabled: false,
    busy: false,
    error: "",
    onFreeze: () => {},
    onRestore: () => {},
  },
  render: (args) => {
    const [kind, setKind] = createSignal(args.kind);
    return (
      <section
        style={{
          "min-height": "380px",
          display: "flex",
          "justify-content": "center",
          "padding-top": "30px",
        }}
      >
        <CollectionModeView
          {...args}
          kind={kind()}
          count={2}
          canRestore={kind() === "manual"}
          onFreeze={() => setKind("manual")}
          onRestore={() => setKind("smart")}
        />
      </section>
    );
  },
} satisfies Meta<typeof CollectionModeView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FreezeAndRestore: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      page.getByRole("button", { name: "Figer la collection Northern Lights" }),
    );
    await expect(page.getByText("Intelligente")).toBeVisible();
    expect(getComputedStyle(page.getByText("Intelligente")).userSelect).toBe("none");
    let dialog = page.getByRole("alertdialog");
    await expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    await expect(page.getByText("Intelligente")).toBeVisible();
    expect(getComputedStyle(page.getByText("Intelligente")).userSelect).toBe("none");
    await userEvent.click(
      page.getByRole("button", { name: "Figer la collection Northern Lights" }),
    );
    dialog = page.getByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Figer" }));
    await expect(page.getByText("Manuelle")).toBeVisible();
    expect(getComputedStyle(page.getByText("Manuelle")).userSelect).toBe("none");
    await userEvent.click(
      page.getByRole("button", { name: "Réactiver la règle de Northern Lights" }),
    );
    dialog = page.getByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Réactiver la règle" }));
    await expect(page.getByText("Intelligente")).toBeVisible();
    expect(getComputedStyle(page.getByText("Intelligente")).userSelect).toBe("none");
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const Manual: Story = { args: { kind: "manual", canRestore: true } };
export const ReadOnly: Story = { args: { kind: "manual", disabled: true } };
export const Failure: Story = {
  args: { error: "The collection changed; refresh before editing." },
};

export const UnsupportedEngine: Story = {
  args: { kind: "smart", disabled: true, disabledReason: "Mettez à jour puis redémarrez Aède." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const freeze = canvas.getByRole("button", { name: "Figer la collection Northern Lights" });
    await expect(freeze).toBeVisible();
    await expect(freeze).toBeDisabled();
    await expect(freeze).toHaveAttribute("title", "Mettez à jour puis redémarrez Aède.");
  },
};
