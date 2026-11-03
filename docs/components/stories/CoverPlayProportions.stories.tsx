import { For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
const meta = {
  title: "Controls/CoverPlayProportions",
  component: CoverPlayView,
  args: { reference: "release:fictional", title: "Album", onPlay: async () => {} },
  render: (args) => (
    <div style={{ display: "flex", "flex-wrap": "wrap", gap: "24px" }}>
      <For each={[180, 360, 560]}>
        {(size) => (
          <article
            class="cover-flow-card central"
            style={{
              position: "relative",
              left: "auto",
              top: "auto",
              transform: "none",
              "--cover-size": `${size}px`,
            }}
          >
            <a href="#fictional">
              <div class="artwork" role="img" aria-label={`Cover ${size}`} data-palette="0">
                <span>Album · {size}px</span>
              </div>
            </a>
            <CoverPlayView {...args} />
          </article>
        )}
      </For>
    </div>
  ),
} satisfies Meta<typeof CoverPlayView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Bounded: Story = {
  play: ({ canvasElement }) => {
    const sizes = [...canvasElement.querySelectorAll(".cover-flow-card")].map((card) => {
      const cover = card.getBoundingClientRect(),
        button = card.querySelector("button")!.getBoundingClientRect();
      expect(Math.abs(button.width - Math.max(32, Math.min(64, cover.width * 0.13)))).toBeLessThan(
        1,
      );
      expect(button.width).toBe(button.height);
      expect(button.right).toBeLessThanOrEqual(cover.right);
      expect(button.top).toBeGreaterThanOrEqual(cover.top);
      return button.width;
    });
    expect(sizes[1]).toBeGreaterThan(sizes[0]!);
    expect(sizes[2]).toBeGreaterThan(sizes[1]!);
    expect(sizes[2]).toBe(64);
  },
};
