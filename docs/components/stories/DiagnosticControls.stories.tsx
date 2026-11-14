import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { DiagnosticControls } from "../../../src/components/DiagnosticControls";
import { t } from "../../../src/i18n";

const meta = {
  title: "Settings/DiagnosticControls",
  component: DiagnosticControls,
  args: {
    available: true,
    live: true,
    text: '2026-11-04T12:00:00.000Z {"category":"lifecycle","code":"startup"}\n2026-11-04T12:00:01.000Z {"category":"playback","status":"playing","policy":"dsp","rate":48000,"underrun_frames":0}',
    onExport: () => {},
    onClear: () => {},
    onCopy: () => {},
  },
  render: (args) => (
    <div class="settings-credits" style={{ width: "min(100%, 720px)" }}>
      <DiagnosticControls {...args} />
    </div>
  ),
} satisfies Meta<typeof DiagnosticControls>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Available: Story = {
  render: (args) => {
    const [message, setMessage] = createSignal(""),
      [live, setLive] = createSignal(true),
      [text, setText] = createSignal(args.text ?? "");
    return (
      <div class="settings-credits" style={{ width: "min(100%, 720px)" }}>
        <DiagnosticControls
          {...args}
          message={message()}
          text={text()}
          live={live()}
          onLiveChange={setLive}
          onCopy={() => setMessage(t("Texte copié."))}
          onExport={() => setMessage(t("Diagnostic enregistré."))}
          onClear={() => {
            setText("");
            setMessage(t("Journal effacé."));
          }}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: t("Journaux de l’application") })).toBeVisible();
    const download = canvas.getByRole("button", { name: t("Exporter le diagnostic") }),
      clear = canvas.getByRole("button", { name: t("Effacer le journal") });
    const first = download.getBoundingClientRect(),
      second = clear.getBoundingClientRect();
    expect(Math.abs(first.height - second.height)).toBeLessThan(1);
    if (Math.abs(first.top - second.top) < 2) {
      expect(Math.abs(first.top + first.height / 2 - second.top - second.height / 2)).toBeLessThan(
        1,
      );
      expect(second.left - first.right).toBeGreaterThanOrEqual(11);
    } else {
      expect(second.top - first.bottom).toBeGreaterThanOrEqual(11);
    }
    expect(first.left).toBeGreaterThanOrEqual(canvasElement.getBoundingClientRect().left);
    expect(second.right).toBeLessThanOrEqual(canvasElement.getBoundingClientRect().right + 1);
    const copy = canvas.getByRole("button", { name: t("Copier le texte") });
    expect(copy.getBoundingClientRect().height).toBe(first.height);
    const journal = canvas.getByRole("log", { name: t("Journal en direct") });
    const rect = journal.getBoundingClientRect();
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.right).toBeLessThanOrEqual(canvasElement.getBoundingClientRect().right + 1);
    expect(getComputedStyle(journal).overflowY).toBe("auto");
    const direct = canvas.getByRole("checkbox", { name: t("Afficher en direct") });
    expect(direct).toBeChecked();
    await userEvent.click(direct);
    expect(direct).not.toBeChecked();
    await userEvent.click(copy);
    await waitFor(() => expect(canvas.getByText(t("Texte copié."))).toBeVisible());
    await userEvent.click(download);
    await waitFor(() => expect(canvas.getByText(t("Diagnostic enregistré."))).toBeVisible());
    await userEvent.click(clear);
    await waitFor(() => expect(canvas.getByText(t("Journal effacé."))).toBeVisible());
  },
};
export const Narrow: Story = {
  ...Available,
  parameters: { viewport: { defaultViewport: "mobile1" } },
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
export const Busy: Story = {
  args: { busy: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: t("Exporter le diagnostic") })).toBeDisabled();
    expect(canvas.getByRole("button", { name: t("Effacer le journal") })).toBeDisabled();
  },
};
export const Unavailable: Story = { args: { available: false } };
export const Incomplete: Story = { args: { incomplete: true } };

export const Copying: Story = {
  args: { busy: true, action: "copy" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: t("Copier le texte") })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(canvas.getByRole("button", { name: t("Exporter le diagnostic") })).not.toHaveAttribute(
      "aria-busy",
    );
  },
};

export const LiveJournal: Story = { render: Available.render! };
