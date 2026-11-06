import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor } from "storybook/test";
import { ArtistHero } from "../../../src/components/ArtistHero";
const banner = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="185"><rect width="1000" height="185" fill="#32464c"/><rect x="5" y="5" width="990" height="175" fill="none" stroke="#b4c975" stroke-width="8"/><text x="500" y="110" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="76" fill="white">HORIZONS</text></svg>')}`;
const meta = {
  title: "Catalog/ArtistHero",
  component: ArtistHero,
  args: { banner, children: undefined },
  render: (args) => (
    <ArtistHero {...args}>
      <div>
        <p class="eyebrow">ARTISTE</p>
        <h1>Horizons</h1>
        <p>Rock</p>
      </div>
    </ArtistHero>
  ),
} satisfies Meta<typeof ArtistHero>;
export default meta;
type Story = StoryObj<typeof meta>;
const check: Story["play"] = async ({ canvasElement }) => {
  const image = canvasElement.querySelector<HTMLImageElement>(".artist-banner")!;
  await waitFor(() => expect(image.naturalWidth).toBeGreaterThan(0));
  const box = image.getBoundingClientRect(),
    hero = image.parentElement!.getBoundingClientRect();
  const imageStyle = getComputedStyle(image);
  const fit = imageStyle.objectFit;
  const tint = getComputedStyle(image.parentElement!).backgroundColor.match(/\d+/g)?.map(Number);
  expect(tint).toHaveLength(3);
  for (const [i, channel] of [50, 70, 76].entries()) {
    expect(Math.abs((tint?.[i] ?? 0) - channel)).toBeLessThan(8);
  }
  const scale =
    fit === "cover"
      ? Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight)
      : Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  expect(image.naturalWidth * scale).toBeLessThanOrEqual(hero.width + 1);
  expect(image.naturalHeight * scale).toBeLessThanOrEqual(hero.height + 1);
  expect(box.left).toBeGreaterThanOrEqual(hero.left);
  const renderedWidth = image.naturalWidth * scale;
  // The mask starts at the image itself, even when the banner leaves space on its left.
  expect(Math.abs(renderedWidth - box.width)).toBeLessThan(1);
  expect(Math.abs(box.right - hero.right)).toBeLessThan(1);
  expect(imageStyle.maskImage).toContain("linear-gradient(to right");
  expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  canvasElement.dataset.artistBannerChecked = "passed";
};
export const FullBanner: Story = { play: check };
export const Narrow: Story = {
  ...FullBanner,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
export const WithoutBanner: Story = { args: { banner: undefined } };

export const LightBanner: Story = {
  args: {
    banner: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="185"><rect width="1000" height="185" fill="#f1e8cf"/></svg>')}`,
  },
  play: async ({ canvasElement }) => {
    const hero = canvasElement.querySelector(".artist-hero")!;
    await waitFor(() => expect(getComputedStyle(hero).backgroundColor).toBe("rgb(241, 232, 207)"));
    const label = hero.querySelector(".eyebrow")!;
    expect(getComputedStyle(label).color).toBe("rgb(216, 243, 106)");
    expect(getComputedStyle(label).backgroundColor).toBe("rgb(26, 28, 29)");
    canvasElement.dataset.artistBannerChecked = "passed";
  },
};

export const Wide: Story = {
  ...FullBanner,
  decorators: [
    (Story) => (
      <div class="artist-banner-wide">
        <Story />
      </div>
    ),
  ],
};
