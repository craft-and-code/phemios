import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createSignal } from "solid-js";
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
    await expect(screen.getByText(/proposez une nouvelle fonction/)).toBeVisible();
    await userEvent.click(screen.getByText("Voir exactement les données du diagnostic"));
    await expect(screen.getByText(/freeBytes/)).toBeVisible();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Joindre le diagnostic au ticket" }),
    );
    await expect(screen.getByRole("checkbox")).not.toBeChecked();
    const send = screen.getByRole("button", { name: "Envoyer le ticket" });
    const form = send.closest("form")!;
    const footer = send.parentElement!;
    await expect(
      Math.abs(send.getBoundingClientRect().right - footer.getBoundingClientRect().right),
    ).toBeLessThanOrEqual(1);
    await expect(
      form.getBoundingClientRect().bottom - send.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(20);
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

export const SingleDownload: Story = {
  render: (args) => {
    const [calls, setCalls] = createSignal(0);
    let finish: (() => void) | undefined;
    return (
      <>
        <SupportForm
          {...args}
          download={() => {
            setCalls(calls() + 1);
            return new Promise<boolean>((resolve) => {
              finish = () => resolve(true);
            });
          }}
        />
        <button type="button" onClick={() => finish?.()}>
          Finish fixture download
        </button>
        <output aria-label="Download calls">{calls()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    const download = screen.getByRole("button", { name: "Télécharger le rapport" });
    await userEvent.dblClick(download);
    expect(screen.getByLabelText("Download calls")).toHaveTextContent("1");
    expect(download).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Finish fixture download" }));
    await waitFor(() => expect(download).toBeEnabled());
    expect(screen.getByText("Rapport téléchargé.")).toBeVisible();
    canvasElement.dataset.supportDownloadChecked = "passed";
  },
};
