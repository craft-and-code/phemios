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
  const fit = getComputedStyle(image).objectFit;
  const scale =
    fit === "cover"
      ? Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight)
      : Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  expect(image.naturalWidth * scale).toBeLessThanOrEqual(hero.width + 1);
  expect(image.naturalHeight * scale).toBeLessThanOrEqual(hero.height + 1);
  expect(box.left).toBeGreaterThanOrEqual(hero.left);
  const renderedWidth = image.naturalWidth * scale;
  const horizontalPosition = Number.parseFloat(getComputedStyle(image).objectPosition) / 100;
  const paintedRight = box.left + (box.width - renderedWidth) * horizontalPosition + renderedWidth;
  expect(Math.abs(paintedRight - hero.right)).toBeLessThan(1);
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
