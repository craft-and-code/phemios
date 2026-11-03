import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { For } from "solid-js";
import { expect } from "storybook/test";
const meta = {
  title: "Media/PlaybackTypography",
  render: () => (
    <>
      <For each={["Les heures bleues", "Les heures bleues et les longues traversées de la nuit"]}>
        {(title) => (
          <header class="playback-view-header">
            <div>
              <h1>{title}</h1>
              <p>Émile Varenne</p>
            </div>
          </header>
        )}
      </For>
      <footer class="player-bar">
        <div class="now-playing">
          <span>
            <span class="playing-title-line">
              <strong>Les heures bleues</strong>
              <span class="playing-favourite">
                <button class="annotation-heart">♡</button>
              </span>
            </span>
            <small class="playing-artist-line">Émile Varenne</small>
          </span>
        </div>
      </footer>
    </>
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const CompactArtists: Story = {
  play: ({ canvasElement }) => {
    for (const block of canvasElement.querySelectorAll(".playback-view-header")) {
      const heading = block.querySelector("h1")!,
        header = heading.getBoundingClientRect(),
        artist = block.querySelector("p")!.getBoundingClientRect();
      expect(artist.top - header.bottom).toBeLessThanOrEqual(0.1);
      expect(artist.top).toBeGreaterThanOrEqual(header.bottom - 0.1);
      const style = getComputedStyle(heading);
      expect(parseFloat(style.lineHeight) / parseFloat(style.fontSize)).toBeLessThanOrEqual(1.16);
    }
    const title = canvasElement.querySelector(".playing-title-line")!.getBoundingClientRect(),
      bottom = canvasElement.querySelector(".playing-artist-line")!.getBoundingClientRect();
    expect(bottom.top - title.bottom).toBeLessThanOrEqual(-3.9);
    canvasElement.dataset.spacingChecked = "passed";
  },
};
