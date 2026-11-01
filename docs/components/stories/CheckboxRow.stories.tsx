import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { CheckboxRow } from "../../../packages/ui/CheckboxRow";
/** Exercise one caption line and wrapped text under the real preferences label styles. */
function CheckboxExamples(props: { disabled: boolean }) {
  const [checked, setChecked] = createSignal(false);
  return (
    <div class="settings-page">
      <section class="settings-card" style={{ width: "280px" }}>
        <CheckboxRow
          disabled={props.disabled}
          checked={checked()}
          onChange={(e) => setChecked(e.currentTarget.checked)}
        >
          Compatibilité ALAC
        </CheckboxRow>
        <CheckboxRow
          disabled={props.disabled}
          checked={checked()}
          onChange={(e) => setChecked(e.currentTarget.checked)}
        >
          Supposer l’ordre Apple lorsque la disposition des canaux manque
        </CheckboxRow>
      </section>
    </div>
  );
}
const meta = {
  title: "Controls/CheckboxRow",
  component: CheckboxExamples,
  args: { disabled: false },
} satisfies Meta<typeof CheckboxExamples>;
export default meta;
type Story = StoryObj<typeof meta>;
export const CenteredAndClickable: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    for (const checkbox of c.getAllByRole("checkbox")) {
      const label = checkbox.closest("label")!,
        caption = label.querySelector("span")!;
      const a = checkbox.getBoundingClientRect(),
        b = caption.getBoundingClientRect();
      expect(Math.abs((a.top + a.bottom - b.top - b.bottom) / 2)).toBeLessThanOrEqual(0.5);
      for (const element of [label, caption, checkbox])
        expect(getComputedStyle(element).cursor).toBe("pointer");
      await userEvent.click(caption);
      await expect(checkbox).toBeChecked();
      await userEvent.click(checkbox);
      await expect(checkbox).not.toBeChecked();
    }
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    for (const checkbox of c.getAllByRole("checkbox")) {
      const label = checkbox.closest("label")!,
        caption = label.querySelector("span")!;
      for (const element of [label, caption, checkbox])
        expect(getComputedStyle(element).cursor).toBe("default");
      await userEvent.click(caption);
      await expect(checkbox).not.toBeChecked();
    }
    canvasElement.dataset.uiChecked = "passed";
  },
};
