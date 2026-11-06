import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { For } from "solid-js";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
const variants = [
  { container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 16 },
  { container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 },
  { container: "dsf", codec: "dsd", sample_rate: 2822400, bit_depth: 1 },
  { container: "m4a", codec: "aac", sample_rate: 44100, bit_depth: null },
  { container: "wav", codec: "pcm", sample_rate: 48000, bit_depth: 16 },
];
const meta = {
  title: "Catalog/AlbumFormatBadges",
  component: AlbumFormatBadges,
  args: { formats: variants },
  render: (args) => (
    <section class="album-page">
      <For each={variants}>
        {(format) => (
          <p class="album-edition-line">
            <a href="#">Artiste</a> · <button class="metadata-link">2026</button>
            <AlbumFormatBadges formats={[format]} />
          </p>
        )}
      </For>
      <p class="album-edition-line">
        <a href="#">Artiste</a> · <button class="metadata-link">2026</button>
        <AlbumFormatBadges formats={args.formats} />
      </p>
    </section>
  ),
} satisfies Meta<typeof AlbumFormatBadges>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SourceFormats: Story = {
  args: { formats: [variants[1]!, { ...variants[1]!, sample_rate: 192000 }] },
  play: async ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll(".album-edition-line")];
    expect(rows[0]).toHaveTextContent("FLACQualité CD");
    expect(rows[1]).toHaveTextContent("Hi-Res");
    expect(rows[2]).toHaveTextContent("DSD64");
    expect(rows[3]).toHaveTextContent("Avec perte");
    for (const row of rows.slice(0, variants.length)) {
      const year = row.querySelector("button")!.getBoundingClientRect();
      for (const badge of row.querySelectorAll(".phemios-status")) {
        const box = badge.getBoundingClientRect();
        expect(Math.abs(box.top + box.height / 2 - year.top - year.height / 2)).toBeLessThan(1);
        expect(parseFloat(getComputedStyle(badge).fontSize)).toBeLessThan(
          parseFloat(getComputedStyle(row.querySelector("button")!).fontSize),
        );
      }
    }
    const mixed = rows.at(-1)!;
    expect(
      [...mixed.querySelectorAll(".phemios-status")].map((badge) => badge.textContent),
    ).toEqual(["FLAC", "Hi-Res"]);
    expect(mixed.querySelector(".album-format-pair")).toHaveAttribute(
      "title",
      "FLAC · 96 kHz / 24 bits ; FLAC · 192 kHz / 24 bits",
    );
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.albumFormatChecked = "passed";
  },
};
export const Narrow: Story = {
  ...SourceFormats,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
