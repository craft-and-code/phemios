import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { TagsFilters } from "../../../src/components/TagsFilters";
import { CatalogActions } from "../../../src/components/CatalogActions";
const meta = {
  title: "Library/TagsFilters",
  component: TagsFilters,
  args: {
    vocabulary: [
      { key: "live", label: "Live", count: 5 },
      { key: "classical", label: "Classical", count: 12 },
    ],
    query: "",
    selected: [],
    onSelect: () => {},
  },
  render: (args) => {
    const [count, setCount] = createSignal<number>(),
      [selected, setSelected] = createSignal<readonly string[]>([]);
    return (
      <>
        <TagsFilters {...args} count={count()} selected={selected()} onSelect={setSelected}>
          <CatalogActions
            reverse={false}
            compact={false}
            onCompact={() => {}}
            onReverse={() => {}}
          />
        </TagsFilters>
        <div class="inline-actions">
          <button onClick={() => setCount(42)}>Load count</button>
          <button onClick={() => setCount(123456)}>Large count</button>
          <button onClick={() => setCount(undefined)}>Fail count</button>
        </div>
      </>
    );
  },
} satisfies Meta<typeof TagsFilters>;
export default meta;
type Story = StoryObj<typeof meta>;
export const StableCount: Story = {
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const canvas = within(canvasElement),
      frame = canvasElement.querySelector(".tags-filter-row")!.getBoundingClientRect();
    const actions = () => canvasElement.querySelector(".catalog-actions")!.getBoundingClientRect();
    const initial = actions();
    expect(Math.abs(initial.right - frame.right)).toBeLessThan(1);
    for (const label of ["Load count", "Large count", "Fail count"]) {
      await userEvent.click(canvas.getByRole("button", { name: label }));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const current = actions();
      expect(Math.abs(current.right - initial.right)).toBeLessThan(1);
      expect(Math.abs(current.top - initial.top)).toBeLessThan(1);
      const count = canvasElement.querySelector(".result-count");
      if (label === "Fail count") expect(count).toBeNull();
      else {
        expect(count).not.toBeNull();
        expect(count!.closest(".selection-filter-end")).not.toBeNull();
        const bounds = count!.getBoundingClientRect();
        if (getComputedStyle(count!.closest(".selection-filter-end")!).display === "grid") {
          expect(Math.abs(bounds.right - frame.right)).toBeLessThan(1);
          expect(bounds.bottom).toBeLessThanOrEqual(current.top);
        } else expect(bounds.right).toBeLessThanOrEqual(current.left);
      }
    }
    await userEvent.click(canvas.getByRole("button", { name: "Live 5" }));
    expect(canvas.getByRole("button", { name: "Live 5" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Toutes les étiquettes" }));
    expect(canvas.getByRole("button", { name: "Live 5" })).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.tagHeaderChecked = "passed";
  },
};
