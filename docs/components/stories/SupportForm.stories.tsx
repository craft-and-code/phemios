import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createSignal } from "solid-js";
import { SupportForm } from "../../../src/components/SupportForm";
import { AccountDisplayNameForm } from "../../../src/components/AccountDisplayNameForm";
import settingsStyles from "../../../src/styles/settings.css?raw";

const meta = {
  title: "Tools/Support",
  component: SupportForm,
  // Match main.tsx: the shared settings stylesheet can load after component styles.
  decorators: [
    (Story) => (
      <>
        <Story />
        <style>{settingsStyles}</style>
      </>
    ),
  ],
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
    expect(getComputedStyle(download).cursor).toBe("default");
    expect(getComputedStyle(screen.getByRole("checkbox").closest("label")!).cursor).toBe("default");
    await userEvent.click(screen.getByRole("button", { name: "Finish fixture download" }));
    await waitFor(() => expect(download).toBeEnabled());
    expect(screen.getByText("Rapport téléchargé.")).toBeVisible();
    canvasElement.dataset.supportDownloadChecked = "passed";
  },
};

/** Labels remain visually attached to their own fields, including with the shared settings styles. */
export const CompactSpacing: Story = {
  render: (args) => (
    <>
      <SupportForm {...args} />
      <section class="settings-card settings-accounts" aria-label="Reference form">
        <AccountDisplayNameForm value="Example" save={async () => {}} />
      </section>
    </>
  ),
  play: async ({ canvasElement, args }) => {
    const screen = within(canvasElement);
    const fields = [
      "Sujet (obligatoire)",
      "Description (obligatoire)",
      "Adresse de réponse (facultative)",
    ];
    const labelGap = (field: HTMLInputElement | HTMLTextAreaElement) => {
      const label = field.labels![0]!;
      const text = document.createTreeWalker(label, NodeFilter.SHOW_TEXT).nextNode()!;
      const range = document.createRange();
      range.selectNodeContents(text);
      return field.getBoundingClientRect().top - range.getBoundingClientRect().bottom;
    };
    const reference = labelGap(screen.getByLabelText("Nom affiché") as HTMLInputElement);
    for (const name of fields) {
      const field = screen.getByLabelText(name) as HTMLInputElement | HTMLTextAreaElement;
      expect(Math.abs(labelGap(field) - reference)).toBeLessThanOrEqual(0.5);
      expect(getComputedStyle(field.labels![0]!).cursor).toBe("pointer");
      if (field.tagName === "INPUT") expect(getComputedStyle(field).cursor).toBe("text");
      await userEvent.click(field.labels![0]!);
      expect(field).toHaveFocus();
    }
    const description = screen.getByLabelText("Description (obligatoire)");
    // Leave the native resize-handle cursor available instead of forcing the I-beam everywhere.
    expect(getComputedStyle(description).cursor).toBe("auto");
    expect(getComputedStyle(description).resize).toBe("vertical");
    const group = screen.getByRole("group", { name: "Diagnostic joint" });
    const first = screen.getByRole("checkbox").closest("label")!;
    const last = screen.getByRole("button", { name: "Télécharger le rapport" }).parentElement!;
    const style = getComputedStyle(group);
    expect(
      parseFloat(style.paddingTop) + parseFloat(getComputedStyle(first).marginTop),
    ).toBeLessThanOrEqual(12);
    expect(
      group.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(13);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    const send = screen.getByRole("button", { name: "Envoyer le ticket" });
    expect((send as HTMLButtonElement).disabled).toBe(!args.canSend || !args.ready);
    expect(getComputedStyle(send).cursor).toBe(args.canSend && args.ready ? "pointer" : "default");
    canvasElement.dataset.supportSpacingChecked = "passed";
  },
};

/** The same production form/cascade and geometry contract cover its non-ready states. */
export const Unconfigured: Story = { ...CompactSpacing, args: { canSend: false } };
export const PreparingDiagnostic: Story = { ...CompactSpacing, args: { ready: false } };
export const FailedDiagnostic: Story = {
  ...CompactSpacing,
  args: { ready: false, reportFailed: true },
};
