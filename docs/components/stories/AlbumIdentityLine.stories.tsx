import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AlbumIdentityLine } from "../../../src/components/AlbumIdentityLine";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
import { DetailTitle } from "../../../src/components/DetailTitle";
import { t } from "../../../src/i18n";
const meta = {
  title: "Catalog/AlbumIdentityLine",
  component: AlbumIdentityLine,
  args: {
    artist: { reference: "artist:ensemble", name: "Ensemble des horizons" },
    missingArtist: undefined,
    year: null,
    onYear: fn(),
  },
  render: (args) => (
    <section class="album-page">
      <div class="detail-hero-text">
        <DetailTitle title="Une édition de vérification" />
        <AlbumIdentityLine {...args}>
          <AlbumFormatBadges
            formats={[{ container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 }]}
          />
        </AlbumIdentityLine>
      </div>
    </section>
  ),
} satisfies Meta<typeof AlbumIdentityLine>;
export default meta;
type Story = StoryObj<typeof meta>;
function textBounds(root: HTMLElement, text: string) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.textContent !== text) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  }
  throw Error(`Missing rendered text: ${text}`);
}
function checkGap(canvasElement: HTMLElement, year: string) {
  const line = canvasElement.querySelector<HTMLElement>(".album-edition-line")!;
  const separator = textBounds(line, "·"),
    date = textBounds(line, year);
  expect(date.top).toBeCloseTo(separator.top, 0);
  expect(date.left - separator.right).toBeCloseTo(12, 0);
  const title = canvasElement.querySelector("h1")!.getBoundingClientRect();
  expect(date.top).toBeGreaterThanOrEqual(title.bottom);
  expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth + 1);
}
export const UnknownYear: Story = {
  play: ({ canvasElement }) => {
    checkGap(canvasElement, t("Année inconnue"));
    expect(
      within(canvasElement).getByRole("link", { name: "Ensemble des horizons" }),
    ).toHaveAttribute("href", "#/artist/artist%3Aensemble");
    canvasElement.dataset.albumYearChecked = "passed";
  },
};
export const KnownYear: Story = {
  args: { year: 2026 },
  play: async ({ canvasElement, args }) => {
    checkGap(canvasElement, "2026");
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: t("Voir les albums de {0}", 2026) }),
    );
    expect(args.onYear).toHaveBeenCalledWith(2026);
    canvasElement.dataset.albumYearChecked = "passed";
  },
};
export const VariousArtists: Story = {
  args: { artist: undefined, missingArtist: "Artistes divers" },
  play: ({ canvasElement }) => {
    checkGap(canvasElement, t("Année inconnue"));
    expect(within(canvasElement).getByText(t("Artistes divers"))).toBeVisible();
    canvasElement.dataset.albumYearChecked = "passed";
  },
};
export const NoArtist: Story = {
  args: { artist: undefined },
  play: ({ canvasElement }) => {
    expect(within(canvasElement).queryByText("·")).toBeNull();
    expect(within(canvasElement).getByText(t("Année inconnue"))).toBeVisible();
    canvasElement.dataset.albumYearChecked = "passed";
  },
};
