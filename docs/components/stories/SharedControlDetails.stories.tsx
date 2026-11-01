import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { Button } from "../../../packages/ui/Button";
import { StatusBadge } from "../../../packages/ui/StatusBadge";
/** Isolate form button and evidence badge styling from unrelated icon documentation. */
function SharedDetails(props: { disabled: boolean }) {
  return (
    <div style={{ display: "flex", gap: "12px", "align-items": "center" }}>
      <Button disabled={props.disabled}>Save</Button>
      <Button disabled={props.disabled} tone="primary">
        Apply
      </Button>
      <StatusBadge tone="clean">Clean</StatusBadge>
    </div>
  );
}
const meta = {
  title: "Controls/SharedDetails",
  component: SharedDetails,
  args: { disabled: false },
} satisfies Meta<typeof SharedDetails>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Badges: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(getComputedStyle(c.getByText("Clean")).userSelect).toBe("none");
    canvasElement.dataset.uiChecked = "passed";
  },
};
