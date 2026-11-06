import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { TaggedCardView } from "../../../src/components/TaggedCardView";
import { PersonalItemGrid } from "../../../src/components/PersonalItemGrid";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
const picture = () => (
  <div class="artwork real-art">
    <span>HORIZONS</span>
  </div>
);
const play = () => (
  <CoverPlayView reference="release:fictional" title="Horizons" onPlay={async () => {}} />
);
const item = {
  kind: "album" as const,
  reference: "release:fictional",
  title: "Un titre suffisamment long pour plusieurs mots",
  metadata: "2026",
  rating: 4,
  audioFormat: "FLAC · 44,1 kHz / 16 bits",
};
function Scene() {
  return (
    <div>
      <section class="tags-page density-compact">
        <div class="album-grid tagged-grid">
          <div class="tagged-card">
            <TaggedCardView
              card={{ reference: item.reference, kind: "album", label: item.title, cover: null }}
              artwork={picture()}
              actions={play()}
            />
          </div>
        </div>
      </section>
      <section class="personal-item-page density-compact">
        <PersonalItemGrid items={[item]} artwork={picture} actions={play} />
      </section>
      <section class="collection-album-results density-compact">
        <div class="album-grid">
          <AlbumCardView
            reference={item.reference}
            href="#/album/release:fictional"
            title={item.title}
            year="2026"
            artwork={
              <div class="artwork real-art">
                <span>HORIZONS</span>
              </div>
            }
            actions={play()}
          />
        </div>
      </section>
    </div>
  );
}
const meta = {
  title: "Library/SharedEntityRows",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Matching: Story = {
  play: async ({ canvasElement }) => {
    const boxes = [...canvasElement.querySelectorAll(".artwork")].map((el) =>
      el.getBoundingClientRect(),
    );
    expect(boxes).toHaveLength(3);
    for (const box of boxes) {
      expect(Math.abs(box.width - boxes[0]!.width)).toBeLessThan(1);
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
      expect(box.width).toBeGreaterThanOrEqual(96);
    }
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.sharedRowsChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Matching,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
