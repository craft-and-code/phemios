import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { GlobalSearchArtwork } from "../../../src/components/GlobalSearchArtwork";
const meta = {
  title: "Library/GlobalSearchArtwork",
  component: GlobalSearchArtwork,
  args: { kind: "works", title: "Œuvre fictive" },
  decorators: [
    (Story) => (
      <div class="global-search-page" style={{ width: "220px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GlobalSearchArtwork>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Missing: Story = {
  play: ({ canvasElement }) => {
    const art = canvasElement.querySelector(".global-search-artwork")!;
    const frame = art.getBoundingClientRect(),
      icon = art.querySelector("svg")!.getBoundingClientRect();
    expect(Math.abs((frame.left + frame.right - icon.left - icon.right) / 2)).toBeLessThan(1);
    expect(Math.abs((frame.top + frame.bottom - icon.top - icon.bottom) / 2)).toBeLessThan(1);
    canvasElement.dataset.searchArtworkChecked = "passed";
  },
};
