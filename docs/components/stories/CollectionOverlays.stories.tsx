import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { CollectionModeView } from "../../../src/components/CollectionModeView";
const meta = {
  title: "Collections/Overlays",
  component: CollectionModeView,
  args: {
    name: "Evening",
    kind: "smart",
    editing: true,
    count: 2,
    canRestore: false,
    disabled: false,
    busy: false,
    error: "",
    onFreeze: () => {},
    onRestore: () => {},
  },
  render: (args) => (
    <div
      style={{
        position: "fixed",
        inset: "0",
        display: "grid",
        "grid-template-columns": "220px 1fr",
      }}
    >
      <aside style={{ position: "relative", "z-index": 20, background: "var(--sidebar)" }}>
        Navigation
      </aside>
      <main style={{ transform: "translateZ(0)", overflow: "auto", padding: "12px" }}>
        <CollectionModeView {...args} />
      </main>
    </div>
  ),
} satisfies Meta<typeof CollectionModeView>;
export default meta;
type Story = StoryObj<typeof meta>;
const test = async (canvasElement: HTMLElement) => {
  const c = within(canvasElement),
    page = within(canvasElement.ownerDocument.body);
  await userEvent.click(c.getByRole("button", { name: "Figer la collection Evening" }));
  const panel = page.getByRole("alertdialog"),
    box = panel.getBoundingClientRect();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(innerWidth);
  expect(panel.contains(document.elementFromPoint(box.left + 10, box.top + 10))).toBe(true);
  const cancel = page.getByRole("button", { name: "Annuler" });
  await expect(cancel).toHaveFocus();
  expect(cancel.matches(":focus-visible")).toBe(true);
  const focused = getComputedStyle(cancel);
  expect(focused.outlineStyle).toBe("none");
  expect(focused.boxShadow).toBe("none");
  expect(focused.borderTopWidth).toBe("1px");
  const accent = getComputedStyle(panel).getPropertyValue("--accent").trim();
  const expected = canvasElement.ownerDocument.createElement("span");
  expected.style.color = accent;
  panel.append(expected);
  await waitFor(() =>
    expect(getComputedStyle(cancel).borderTopColor).toBe(getComputedStyle(expected).color),
  );
  expected.remove();
  const confirm = within(panel).getByRole("button", { name: "Figer" }),
    initialConfirmBorder = getComputedStyle(confirm).borderTopColor,
    initialConfirmBox = confirm.getBoundingClientRect();
  confirm.focus();
  expect(confirm.matches(":focus-visible")).toBe(true);
  expect(getComputedStyle(confirm).outlineStyle).toBe("none");
  expect(getComputedStyle(confirm).boxShadow).toBe("none");
  expect(getComputedStyle(confirm).borderTopWidth).toBe("1px");
  await waitFor(() =>
    expect(getComputedStyle(confirm).borderTopColor).not.toBe(initialConfirmBorder),
  );
  expect(confirm.getBoundingClientRect().width).toBe(initialConfirmBox.width);
  expect(confirm.getBoundingClientRect().height).toBe(initialConfirmBox.height);
  cancel.focus();
  panel.dispatchEvent(new Event("cancel", { cancelable: true }));
  await expect(page.queryByRole("alertdialog")).toBeNull();
  await expect(c.getByRole("button", { name: "Figer la collection Evening" })).toHaveFocus();
  canvasElement.dataset.uiChecked = "passed";
};
export const AboveNavigation: Story = { play: async ({ canvasElement }) => test(canvasElement) };
export const BottomEdge: Story = {
  render: (args) => (
    <div style={{ position: "fixed", right: "8px", bottom: "12px" }}>
      <CollectionModeView {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => test(canvasElement),
};
