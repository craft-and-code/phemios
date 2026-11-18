import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { HistoryResetView } from "../../../src/components/HistoryResetView";

const meta = {
  title: "Library/HistoryReset",
  component: HistoryResetView,
  args: { writable: true, readOnly: false, onConfirm: async () => {} },
} satisfies Meta<typeof HistoryResetView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Confirmation: Story = {
  render: (args) => {
    const [calls, setCalls] = createSignal(0);
    return (
      <section class="page personal-page" style={{ width: "min(100%, 480px)" }}>
        <div class="personal-selection-actions history-selection-actions">
          <div class="history-reset">
            <HistoryResetView
              {...args}
              onConfirm={async () => {
                setCalls((previous) => previous + 1);
                if (calls() === 1) throw new Error("Le serveur de test est occupé.");
              }}
            />
          </div>
        </div>
        <p data-history-marker>Une écoute de démonstration</p>
        <output aria-label="Demandes de réinitialisation">{calls()}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const trigger = view.getByRole("button", { name: "Réinitialiser l’historique" });
    const marker = canvasElement.querySelector("[data-history-marker]")!;
    const top = marker.getBoundingClientRect().top;
    const count = view.getByLabelText("Demandes de réinitialisation");
    await userEvent.click(trigger);
    const modal = () => page.getByRole("alertdialog", { name: "Réinitialiser l’historique" });
    expect(modal().matches(":modal")).toBe(true);
    expect(within(modal()).getByRole("button", { name: "Annuler" })).toHaveFocus();
    expect(marker.getBoundingClientRect().top).toBe(top);
    expect(count).toHaveTextContent("0");
    modal().dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(page.queryByRole("alertdialog")).toBeNull();
    expect(trigger).toHaveFocus();

    await userEvent.click(trigger);
    await userEvent.click(within(modal()).getByRole("button", { name: "Effacer mon historique" }));
    expect(within(modal()).getByRole("alert")).toHaveTextContent("Le serveur de test est occupé.");
    expect(marker.getBoundingClientRect().top).toBe(top);
    await userEvent.click(within(modal()).getByRole("button", { name: "Effacer mon historique" }));
    expect(page.queryByRole("alertdialog")).toBeNull();
    expect(count).toHaveTextContent("2");
    expect(marker.getBoundingClientRect().top).toBe(top);
    canvasElement.dataset.historyResetChecked = "passed";
  },
};
