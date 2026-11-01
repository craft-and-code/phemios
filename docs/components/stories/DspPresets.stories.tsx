import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import settingsStyles from "../../../src/styles/settings.css?raw";
import { PresetLibrary } from "../../../packages/ui/PresetLibrary";
const meta = {
  title: "Settings/DspPresets",
  component: PresetLibrary,
  args: {
    read: async () => "{}",
    commit: () => {},
    call: async () =>
      JSON.stringify({
        version: 1,
        revision: 1,
        presets: [{ id: "flat", name: "Neutral", readonly: true }],
      }),
  },
} satisfies Meta<typeof PresetLibrary>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AlignedControls: Story = {
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <PresetLibrary {...args} />
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("DSP presets"));
    const choice = c.getByRole("combobox"),
      refresh = c.getByRole("button", { name: "Refresh" }),
      apply = c.getByRole("button", { name: "Apply to next starts" });
    await waitFor(() => expect(refresh).toBeEnabled());
    const box = choice.getBoundingClientRect();
    expect(Math.abs(box.height - refresh.getBoundingClientRect().height)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - apply.getBoundingClientRect().height)).toBeLessThanOrEqual(1);
    await userEvent.click(choice);
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", { name: "Neutral ◆" }),
    );
    await expect(choice).toHaveTextContent("Neutral");
    const exported = c.getByRole("button", { name: "Export preset" }).getBoundingClientRect();
    expect(Math.abs(exported.height - box.height)).toBeLessThanOrEqual(1);
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const FrenchControlsWithLateHostStyles: Story = {
  args: { labels: { export: "Exporter le préréglage", import: "Importer un préréglage JSON" } },
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <PresetLibrary {...args} />
      </section>
      <style>{settingsStyles}</style>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByText("DSP presets"));
    const refresh = c.getByRole("button", { name: "Refresh" }).getBoundingClientRect();
    const button = c
      .getByRole("button", { name: "Exporter le préréglage" })
      .getBoundingClientRect();
    const file = c.getByLabelText("Importer un préréglage JSON").getBoundingClientRect();
    expect(Math.abs(button.height - refresh.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(button.bottom - file.bottom)).toBeLessThanOrEqual(1);
    canvasElement.dataset.uiChecked = "passed";
  },
};
