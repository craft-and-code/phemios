import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { For } from "solid-js";
import { FrequencyBars } from "../../../src/components/FrequencyBars";
import { PlaybackLyrics } from "../../../src/components/PlaybackLyrics";
import "../../../src/components/PresentationDialog.css";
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

function TelevisionLyricsHeader(props: { hidden?: boolean; title?: string }) {
  return (
    <section class="playback-page is-immersive is-television">
      <div class="playback-main">
        <div class="playback-stage">
          <header class="playback-view-header">
            <a href="#/album/fixture" aria-label="Album de démonstration">
              <div
                class="artwork"
                role="img"
                aria-label="Pochette de démonstration"
                data-palette="2"
              />
            </a>
            <div>
              <h1>
                <a href="#/track/fixture">
                  {props.title ??
                    "Les heures bleues et les longues traversées de la nuit, au fil des paysages et des lumières qui passent"}
                </a>
              </h1>
              <p>
                <a href="#/artist/fixture">Émile Varenne</a>
              </p>
            </div>
          </header>
          <div class="playback-visuals">
            <FrequencyBars
              levels={Array(24).fill(0.35)}
              frequencies={Array.from({ length: 24 }, (_, index) => 31.5 * 2 ** (index / 2.4))}
              rate={48000}
              position={0}
              reference="fixture:tv"
              playing={false}
            />
            <PlaybackLyrics text="Une lumière traverse la nuit" floating hidden={!!props.hidden} />
          </div>
        </div>
      </div>
    </section>
  );
}
export const TelevisionFloatingLyrics: Story = {
  render: () => <TelevisionLyricsHeader />,
  play: async ({ canvasElement }) => {
    await canvasElement.ownerDocument.fonts.ready;
    const frame = canvasElement.querySelector(".playback-main")!.getBoundingClientRect(),
      cover = canvasElement
        .querySelector(".playback-view-header .artwork")!
        .getBoundingClientRect(),
      title = canvasElement.querySelector(".playback-view-header h1")!.getBoundingClientRect(),
      artist = canvasElement.querySelector(".playback-view-header p")!.getBoundingClientRect();
    expect(cover.left - frame.left).toBeGreaterThan(20);
    const firstBand = canvasElement
      .querySelector(".frequency-backdrop > div:not(.frequency-peaks)")!
      .getBoundingClientRect();
    expect(Math.abs(cover.left - firstBand.left)).toBeLessThan(1);
    const header = canvasElement.querySelector(".playback-view-header")!.getBoundingClientRect(),
      metadata = canvasElement
        .querySelector(".playback-view-header > div")!
        .getBoundingClientRect();
    expect(Math.abs(header.height - Math.max(cover.height, metadata.height))).toBeLessThan(1);
    expect(
      Math.abs((cover.top + cover.bottom) / 2 - (metadata.top + metadata.bottom) / 2),
    ).toBeLessThan(1);
    expect(Math.abs(title.left - artist.left)).toBeLessThan(1);
    expect(title.left - cover.right).toBeGreaterThan(10);
    expect(title.right).toBeLessThanOrEqual(frame.right);
    expect(artist.right).toBeLessThanOrEqual(frame.right);
    canvasElement.dataset.televisionLyricsInsetChecked = "passed";
  },
};
export const TelevisionHiddenLyrics: Story = {
  ...TelevisionFloatingLyrics,
  render: () => <TelevisionLyricsHeader hidden />,
};

export const TelevisionShortTitle: Story = {
  ...TelevisionFloatingLyrics,
  render: () => <TelevisionLyricsHeader title="Les heures bleues" />,
};
