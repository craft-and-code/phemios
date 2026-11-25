import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent } from "storybook/test";
import { For } from "solid-js";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { Icon } from "../../../src/components/Icon";
import landscape from "../../../public/demo/landscape.svg";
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

const coverExamples = [
  { title: "Album présent", missing: false, image: landscape },
  { title: "Album manquant", missing: true, image: landscape },
  ...["white", "black"].map((colour) => ({
    title: colour === "white" ? "Pochette claire" : "Pochette sombre",
    missing: true,
    image: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><rect width="220" height="220" fill="${colour}"/></svg>`)}`,
  })),
];

/** The real card and artwork styles distinguish missing albums without fading their images. */
export const MissingCover: Story = {
  render: () => (
    <div style={{ display: "flex", "flex-wrap": "wrap", gap: "20px" }}>
      {coverExamples.map(({ title, missing, image }) => (
        <div
          class={missing ? "missing-album" : undefined}
          style={{ width: "220px", "max-width": "100%" }}
        >
          <AlbumCardView
            href="#fixture"
            title={title}
            year={2026}
            actions={null}
            artwork={
              <div class={`artwork real-art ${missing ? "missing-release-art" : ""}`}>
                <img src={image} alt={title} />
                {missing && (
                  <span class="missing-mark">
                    <Icon name="missing" />
                    <span>Manquant</span>
                  </span>
                )}
              </div>
            }
          />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const missing = canvasElement.querySelector<HTMLElement>(".missing-album")!;
    const cover = missing.querySelector<HTMLElement>(".missing-release-art")!;
    const image = cover.querySelector("img")!;
    await image.decode();
    const fullOpacity = () => {
      for (const element of [missing, cover, image]) {
        expect(getComputedStyle(element).opacity).toBe("1");
        expect(getComputedStyle(element).filter).toBe("none");
      }
    };
    fullOpacity();
    const size = cover.getBoundingClientRect();
    await userEvent.hover(cover);
    fullOpacity();
    expect(cover.getBoundingClientRect().width).toBe(size.width);
    expect(cover.getBoundingClientRect().height).toBe(size.height);
    expect(missing.querySelector(".missing-mark")).toHaveTextContent("Manquant");
    await userEvent.unhover(cover);
    fullOpacity();
    await document.fonts.ready;
    const luminance = (channels: number[]) =>
      channels.reduce((sum, value, index) => {
        const channel = value / 255;
        return (
          sum +
          [0.2126, 0.7152, 0.0722][index]! *
            (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
    for (const marker of canvasElement.querySelectorAll<HTMLElement>(".missing-mark")) {
      const label = marker.querySelector("span")!;
      const range = document.createRange();
      range.selectNodeContents(label);
      const textBox = range.getBoundingClientRect(),
        band = marker.getBoundingClientRect();
      const above = textBox.top - band.top,
        below = band.bottom - textBox.bottom;
      expect(above).toBeGreaterThanOrEqual(5);
      expect(below).toBeCloseTo(above, 0);
      const artwork = marker.closest(".artwork")!.getBoundingClientRect();
      expect(band.left - artwork.left).toBeCloseTo(artwork.right - band.right, 0);
      expect(band.width).toBeGreaterThanOrEqual(artwork.width - 2);
      const background = getComputedStyle(marker)
        .backgroundColor.match(/[\d.]+/g)!
        .map(Number);
      const foreground = getComputedStyle(label)
        .color.match(/[\d.]+/g)!
        .map(Number);
      const alpha = background[3] ?? 1;
      for (const surface of [0, 255]) {
        const effective = background
          .slice(0, 3)
          .map((channel) => channel * alpha + surface * (1 - alpha));
        const light = Math.max(luminance(foreground), luminance(effective));
        const dark = Math.min(luminance(foreground), luminance(effective));
        expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
    canvasElement.dataset.missingCoverChecked = "passed";
  },
};
