import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { SpectrogramPreferencesView } from "../../../src/components/SpectrogramPreferencesView";
import {
  defaultSpectrogramSettings,
  parseSpectrogramSettings,
} from "../../../src/library/spectrogram-settings";
const meta = {
  title: "Settings/SpectrogramPreferences",
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Drawing: Story = {
  render: () => {
    const [value, setValue] = createSignal(defaultSpectrogramSettings),
      [error, setError] = createSignal("");
    return (
      <section class="page settings-page">
        <SpectrogramPreferencesView
          value={value()}
          onChange={setValue}
          error={error()}
          onSave={() => {
            try {
              parseSpectrogramSettings(value());
              setError("");
            } catch (failure) {
              setError(String(failure));
            }
          }}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Grand · 1800 × 940" }));
    expect(c.getByRole("spinbutton", { name: "Largeur du graphique (px)" })).toHaveValue(1800);
    await userEvent.click(c.getByRole("button", { name: "Enregistrer les réglages" }));
    for (const element of canvasElement.querySelectorAll("input,button,.choice-select")) {
      const box = element.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(window.innerWidth + 1);
    }
    const height = c
        .getByRole("spinbutton", { name: "Hauteur du graphique (px)" })
        .getBoundingClientRect(),
      preset = c.getByRole("button", { name: "Standard · 1200 × 627" }).getBoundingClientRect();
    if (preset.left > height.right && Math.abs(preset.top - height.top) < 50)
      expect(Math.abs(preset.bottom - height.bottom)).toBeLessThanOrEqual(1);
    canvasElement.dataset.drawingChecked = "passed";
  },
};
