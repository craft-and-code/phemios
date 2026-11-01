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
    disabled: false,
    busy: false,
    error: "",
    onFreeze: () => {},
    onEdit: () => {},
    onRestore: () => {},
  },
  render: (args) => {
    const [kind, setKind] = createSignal(args.kind),
      [edited, setEdited] = createSignal(false);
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
          onEdit={() => setEdited(true)}
        />
        <output>{edited() ? "Editor requested" : ""}</output>
      </section>
    );
  },
} satisfies Meta<typeof CollectionModeView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FreezeAndRestore: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Figer la collection Northern Lights" }),
    );
    await expect(
      canvas.queryByRole("button", { name: "Figer la collection Northern Lights" }),
    ).toBeNull();
    const manual = canvas.getByRole("button", { name: "Mode de Northern Lights : Manuelle" });
    await expect(manual).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(manual);
    await userEvent.click(canvas.getByRole("button", { name: "Réactiver la règle d’origine…" }));
    await expect(
      canvas.getByText("La règle remplacera vos ajustements manuels. Continuer ?"),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Réactiver la règle" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Annuler" }));
    await expect(manual).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Réactiver la règle d’origine…" }));
    await userEvent.click(canvas.getByRole("button", { name: "Réactiver la règle" }));
    await expect(
      canvas.getByRole("button", { name: "Mode de Northern Lights : Intelligente" }),
    ).toBeVisible();
  },
};
export const Manual: Story = {
  args: { kind: "manual", canRestore: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Mode de Northern Lights : Manuelle" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Modifier le contenu" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Editor requested");
  },
};
export const ReadOnly: Story = { args: { kind: "manual", disabled: true } };
export const Failure: Story = {
  args: { error: "The collection changed; refresh before editing." },
};

export const UnsupportedEngine: Story = {
  args: { kind: "smart", disabled: true, disabledReason: "Mettez à jour puis redémarrez Aède." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const freeze = canvas.getByRole("button", { name: "Figer la collection Northern Lights" });
    await expect(freeze).toBeVisible();
    await expect(freeze).toBeDisabled();
    await expect(freeze).toHaveAttribute("title", "Mettez à jour puis redémarrez Aède.");
  },
};
