import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { PlaybackCompatibilityView } from "../../../src/components/PlaybackCompatibilityView";
const meta = {
  title: "Settings/PlaybackCompatibility",
  component: PlaybackCompatibilityView,
  args: { rate: 88200, alac: false, disabled: false, onRate: () => {}, onAlac: () => {} },
  render: (args) => {
    const [alac, setAlac] = createSignal(args.alac),
      [rate, setRate] = createSignal(args.rate);
    return (
      <div class="settings-page">
        <PlaybackCompatibilityView
          {...args}
          rate={rate()}
          alac={alac()}
          onRate={setRate}
          onAlac={setAlac}
        />
      </div>
    );
  },
} satisfies Meta<typeof PlaybackCompatibilityView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Controls: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      checkbox = c.getByRole("checkbox", {
        name: "Supposer l’ordre Apple lorsque la disposition des canaux manque",
      });
    const label = checkbox.closest("label")!,
      caption = label.querySelector("span")!,
      a = checkbox.getBoundingClientRect(),
      b = caption.getBoundingClientRect();
    expect(Math.abs((a.top + a.bottom - b.top - b.bottom) / 2)).toBeLessThanOrEqual(0.5);
    for (const element of [label, caption, checkbox])
      expect(getComputedStyle(element).cursor).toBe("pointer");
    const select = c.getByRole("combobox");
    await expect(select.tagName).toBe("BUTTON");
    await userEvent.click(select);
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", { name: "176,4 kHz" }),
    );
    await expect(select).toHaveTextContent("176,4 kHz");
    await userEvent.click(caption);
    await expect(checkbox).toBeChecked();
    await userEvent.click(checkbox);
    await expect(checkbox).not.toBeChecked();
    canvasElement.dataset.uiChecked = "passed";
  },
};
