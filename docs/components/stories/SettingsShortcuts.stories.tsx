import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { SettingsShortcutsView } from "../../../src/components/SettingsShortcutsView";
import { defaultShortcuts } from "../../../src/navigation/shortcuts-policy";

const meta = {
  title: "Settings/Shortcuts",
  component: SettingsShortcutsView,
  args: { value: defaultShortcuts, error: "", onUpdate: () => {}, onReset: () => {} },
} satisfies Meta<typeof SettingsShortcutsView>;
export default meta;

export const Compact: StoryObj<typeof meta> = {
  render: (args) => (
    <section class="settings-page" style={{ width: "152px", "max-width": "100%" }}>
      <div id="settings-panel">
        <SettingsShortcutsView {...args} />
      </div>
    </section>
  ),
  play: async ({ canvasElement }) => {
    const panel = canvasElement.querySelector<HTMLElement>("#settings-panel")!;
    const bounds = panel.getBoundingClientRect();
    for (const control of panel.querySelectorAll("button, input")) {
      const rect = control.getBoundingClientRect();
      expect(rect.width).toBeGreaterThanOrEqual(24);
      expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
    }
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Lecture / pause", { exact: true }));
    expect(canvas.getByRole("textbox", { name: "Lecture / pause" })).toHaveFocus();
    canvasElement.dataset.compactShortcutsChecked = "passed";
  },
};
