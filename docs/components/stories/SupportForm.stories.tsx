import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { SupportForm } from "../../../src/components/SupportForm";

const meta = {
  title: "Tools/Support",
  component: SupportForm,
  args: {
    canSend: true,
    ready: true,
    report: '{"schema":1,"host":{"freeBytes":520}}',
    refresh: () => {},
    download: async () => true,
    send: async () => {},
  },
} satisfies Meta<typeof SupportForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    await userEvent.click(screen.getByText("Voir exactement les données du diagnostic"));
    await expect(screen.getByText(/freeBytes/)).toBeVisible();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Joindre le diagnostic au ticket" }),
    );
    await expect(screen.getByRole("checkbox")).not.toBeChecked();
    const send = screen.getByRole("button", { name: "Envoyer le ticket" });
    await userEvent.click(send);
    const subject = screen.getByLabelText("Sujet (obligatoire)");
    await expect(subject).toHaveFocus();
    await userEvent.type(subject, "Format de sortie");
    await userEvent.type(screen.getByLabelText("Description (obligatoire)"), "Le son est absent.");
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.click(send);
    await expect(await screen.findByText(/Ticket reçu/)).toBeVisible();
    canvasElement.dataset.supportChecked = "passed";
  },
};
