import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { encyclopediaRows } from "../../../src/encyclopedia/catalog";
import { ReferenceGrid } from "../../../src/encyclopedia/ReferenceGrid";
import { locale } from "../../../src/i18n";

const meta = {
  title: "Tools/Encyclopedia",
  parameters: { layout: "padded" },
  args: { maxWidth: "100%" },
  render: (args) => (
    <div style={{ "max-width": args.maxWidth }}>
      <ReferenceGrid rows={encyclopediaRows("", "", locale())} />
    </div>
  ),
} satisfies Meta<{ maxWidth: string }>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReferenceCards: Story = {
  play: ({ canvasElement }) => {
    const [first, ...others] = within(canvasElement)
      .getAllByRole("article")
      .map((card) => card.getBoundingClientRect());
    if (!first) throw new Error("No reference cards rendered.");
    const nextColumn = others.find((card) => card.top === first.top);
    const nextRow = others.find((card) => card.left === first.left);
    if (!nextRow) throw new Error("No second row of reference cards rendered.");
    const horizontalGap = nextColumn ? nextColumn.left - first.right : 18;
    expect(horizontalGap).toBeCloseTo(18, 1);
    expect(nextRow.top - first.bottom).toBeCloseTo(horizontalGap, 1);
    canvasElement.dataset.referenceGapsChecked = "passed";
  },
};

export const NarrowReferenceCards: Story = {
  ...ReferenceCards,
  args: { maxWidth: "320px" },
};

export const CompactReferenceCards: Story = {
  args: { maxWidth: "152px" },
  play: ({ canvasElement }) => {
    const cards = within(canvasElement).getAllByRole("article");
    for (const card of cards) {
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    }
    const [first, second] = cards;
    expect(second!.getBoundingClientRect().top - first!.getBoundingClientRect().bottom).toBeCloseTo(
      18,
      1,
    );
    canvasElement.dataset.referenceGapsChecked = "passed";
  },
};
