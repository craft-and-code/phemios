import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { AlbumNormalizationSettingsView } from "../../../src/components/AlbumNormalizationSettingsView";
const meta = {
  title: "Settings/AlbumNormalization",
  component: AlbumNormalizationSettingsView,
  args: { enabled: false, disabled: false, onChange: () => {} },
  render: (args) => {
    const [enabled, setEnabled] = createSignal(args.enabled);
    return (
      <div class="settings-page" style={{ "max-width": "700px", margin: "24px" }}>
        <AlbumNormalizationSettingsView {...args} enabled={enabled()} onChange={setEnabled} />
      </div>
    );
  },
} satisfies Meta<typeof AlbumNormalizationSettingsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Controls: Story = {
  play: async ({ canvasElement }) => {
    const checkbox = within(canvasElement).getByRole("checkbox");
    expect(checkbox).not.toBeChecked();
    const label = checkbox.closest("label")!,
      caption = label.querySelector("span")!;
    const a = checkbox.getBoundingClientRect(),
      b = caption.getBoundingClientRect();
    expect(Math.abs((a.top + a.bottom - b.top - b.bottom) / 2)).toBeLessThanOrEqual(0.5);
    expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvasElement.getBoundingClientRect().right,
    );
    await userEvent.click(caption);
    expect(checkbox).toBeChecked();
    await userEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const checkbox = within(canvasElement).getByRole("checkbox");
    expect(checkbox).toBeDisabled();
    await userEvent.click(checkbox.closest("label")!);
    expect(checkbox).not.toBeChecked();
    canvasElement.dataset.uiChecked = "passed";
  },
};
