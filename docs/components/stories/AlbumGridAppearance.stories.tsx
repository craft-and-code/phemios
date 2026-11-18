import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent } from "storybook/test";
import { For } from "solid-js";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { AlbumUnplayed } from "../../../src/components/AlbumUnplayed";
import { albumFormatLabel } from "../../../src/library/album-format";
const title =
  "Une édition au titre très long dont les mots et les caractères " + "SansEspace".repeat(20);
const meta = {
  title: "Media/AlbumGridAppearance",
  component: AlbumCardView,
  args: { href: "#fixture", title, year: 2026, artwork: <div />, actions: <div /> },
  render: (args) => (
    <div style={{ display: "flex", "flex-wrap": "wrap", gap: "20px" }}>
      <For each={[150, 220, 320]}>
        {(size) => (
          <div class="album-grid" style={{ width: `${size}px`, "max-width": "100%" }}>
            <AlbumCardView
              {...args}
              source={<span class="source-badge">L</span>}
              audioFormat={albumFormatLabel([
                { container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 },
              ])}
              artwork={
                <div class="artwork" style={{ "aspect-ratio": "1", background: "#36504d" }}>
                  <AlbumUnplayed visible />
                </div>
              }
              actions={
                <>
                  <CoverPlayView
                    title={title}
                    reference="release:fixture"
                    onPlay={async () => {}}
                  />
                  <ListenLaterButtonView title={title} selected={false} onToggle={async () => {}} />
                </>
              }
            />
          </div>
        )}
      </For>
    </div>
  ),
} satisfies Meta<typeof AlbumCardView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SharedGrid: Story = {
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    for (const card of canvasElement.querySelectorAll<HTMLElement>(".album-card")) {
      const heading = card.querySelector<HTMLElement>("strong")!;
      expect(heading.getAttribute("title")).toBe(title);
      expect(heading.getBoundingClientRect().height).toBeLessThanOrEqual(
        parseFloat(getComputedStyle(heading).lineHeight) * 2 + 1,
      );
      expect(heading.scrollHeight).toBeGreaterThan(heading.clientHeight);
      expect(card.querySelector(".album-audio-format")).toHaveTextContent(
        "FLAC · 96 kHz / 24 bits",
      );
      expect(
        card.querySelector('[aria-label="Album pas encore écouté intégralement"]'),
      ).toBeVisible();
      const swatch = document.createElement("span");
      swatch.style.color = "var(--accent)";
      card.append(swatch);
      const accent = getComputedStyle(swatch).color;
      swatch.remove();
      for (const button of card.querySelectorAll<HTMLElement>("button.cover-play")) {
        const resting = getComputedStyle(button).backgroundColor;
        await userEvent.hover(button);
        button.focus();
        expect(getComputedStyle(button).backgroundColor).toBe(resting);
        expect(getComputedStyle(button).borderTopColor).toBe(accent);
        expect(getComputedStyle(button).color).toBe(accent);
        expect(getComputedStyle(button.querySelector("svg")!).color).toBe(
          getComputedStyle(button).color,
        );
        button.blur();
        await userEvent.unhover(button);
      }
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.albumGridChecked = "passed";
  },
};
