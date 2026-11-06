import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { TaggedCardView } from "../../../src/components/TaggedCardView";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
const picture = () => (
  <div class="artwork real-art tagged-artwork">
    <img
      alt=""
      src={`data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#31544b"/></svg>')}`}
    />
  </div>
);
function Scene() {
  return (
    <section class="density-compact">
      <div class="album-grid tagged-grid">
        <div class="tagged-card tags-page density-compact">
          <TaggedCardView
            card={{
              reference: "release:fictional",
              kind: "album",
              label: "Un album dont le titre occupe plusieurs mots",
              cover: null,
            }}
            artwork={picture()}
            actions={
              <button class="cover-play icon-button" aria-label="Play">
                ▶
              </button>
            }
          />
        </div>
        <AlbumCardView
          href="#reference"
          title="Reference"
          year="2026"
          artwork={picture()}
          actions={
            <button class="cover-play icon-button" aria-label="Reference Play">
              ▶
            </button>
          }
        />
      </div>
    </section>
  );
}
const meta = {
  title: "Data/TaggedCards",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Compact: Story = {
  play: async ({ canvasElement }) => {
    const covers = [...canvasElement.querySelectorAll(".artwork")].map((el) =>
      el.getBoundingClientRect(),
    );
    expect(covers).toHaveLength(2);
    const rows = [...canvasElement.querySelectorAll(".album-card")].map((el) =>
      el.getBoundingClientRect(),
    );
    expect(Math.abs(rows[0]!.width - rows[1]!.width)).toBeLessThan(1);
    expect(covers[0]!.width).toBeGreaterThan(covers[1]!.width * 1.5);
    expect(covers[0]!.width).toBeLessThanOrEqual(112);
    expect(Math.abs(covers[0]!.height - covers[0]!.width)).toBeLessThan(1);
    canvasElement.dataset.taggedCardsChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Compact,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
