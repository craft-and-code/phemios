import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { AccountBackupView } from "../../../src/components/AccountBackupView";
import type { DocumentPreview } from "../../../src/library/library-tools";
const meta = {
  title: "Settings/AccountBackup",
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Personal: Story = {
  render: () => {
    const [preview, setPreview] = createSignal<DocumentPreview | null>(null),
      [confirm, setConfirm] = createSignal(false);
    return (
      <AccountBackupView
        name="Alice"
        connected
        readOnly={false}
        busy={false}
        preview={preview()}
        confirm={confirm()}
        error=""
        message=""
        onExport={() => {}}
        onExamine={() =>
          setPreview({
            ticket: 1,
            kind: "account",
            summary: {
              annotations: 12,
              playlists: 2,
              collections: 4,
              physical_items: 6,
              photos: 8,
            },
          })
        }
        onAskRestore={() => setConfirm(true)}
        onRestore={() => {
          setConfirm(false);
          setPreview(null);
        }}
        onCancel={() => setPreview(null)}
        onDismissConfirmation={() => setConfirm(false)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText("Sauvegarde complète d’Aède")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Importer mes données" }));
    expect(canvas.getByRole("heading", { name: "Aperçu avant restauration" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Restaurer mes données" }));
    const dialog = within(document.body).getByRole("alertdialog", {
      name: "Restaurer les données de mon compte",
    });
    expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
    expect(dialog).toHaveTextContent("Alice");
    expect(dialog).toHaveTextContent("aucun autre compte");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(within(document.body).queryByRole("alertdialog")).toBeNull();
    expect(canvas.getByRole("heading", { name: "Aperçu avant restauration" })).toBeVisible();
    for (const button of canvas.getAllByRole("button")) {
      const bounds = button.getBoundingClientRect(),
        host = canvasElement.getBoundingClientRect();
      expect(bounds.right).toBeLessThanOrEqual(host.right + 1);
    }
  },
};
