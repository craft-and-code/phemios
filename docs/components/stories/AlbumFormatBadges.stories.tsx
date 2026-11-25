import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { For } from "solid-js";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
import { TrackAuthenticityBadges } from "../../../src/components/TrackAuthenticityBadges";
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
          <div class="format-example">
            <div class="detail-title">
              <h1>Un album de démonstration</h1>
            </div>
            <div class="detail-badges">
              <AlbumFormatBadges formats={[format]} />
            </div>
          </div>
        )}
      </For>
      <div class="format-example">
        <div class="detail-title">
          <h1>Une édition à plusieurs formats</h1>
        </div>
        <div class="detail-badges">
          <AlbumFormatBadges formats={args.formats} />
        </div>
      </div>
    </section>
  ),
} satisfies Meta<typeof AlbumFormatBadges>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SourceFormats: Story = {
  args: { formats: [variants[1]!, { ...variants[1]!, sample_rate: 192000 }] },
  play: async ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll(".format-example")];
    expect(rows[0]).toHaveTextContent("FLACQualité CD");
    expect(rows[1]).toHaveTextContent("Hi-Res");
    expect(rows[2]).toHaveTextContent("DSD64");
    expect(rows[3]).toHaveTextContent("Avec perte");
    for (const row of rows.slice(0, variants.length)) {
      const title = row.querySelector("h1")!.getBoundingClientRect();
      for (const badge of row.querySelectorAll(".phemios-status")) {
        const box = badge.getBoundingClientRect();
        expect(box.top).toBeGreaterThanOrEqual(title.bottom);
        expect(parseFloat(getComputedStyle(badge).fontSize)).toBeLessThan(
          parseFloat(getComputedStyle(row.querySelector("h1")!).fontSize),
        );
      }
    }
    const mixed = rows.at(-1)!;
    expect(
      [...mixed.querySelectorAll(".phemios-status")].map((badge) => badge.textContent),
    ).toEqual(["FLAC", "Hi-Res"]);
    expect(mixed.querySelector(".phemios-status")).toHaveAttribute(
      "title",
      "FLAC · 96 kHz / 24 bits ; FLAC · 192 kHz / 24 bits",
    );
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.albumFormatChecked = "passed";
  },
};
export const Narrow = {
  ...SourceFormats,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Story;

export const TrackAnalysisNarrow: Story = {
  decorators: Narrow.decorators,
  render: () => (
    <div class="track-page">
      <For each={[false, true]}>
        {(stale) => (
          <div class="format-example">
            <div class="detail-title">
              <h1>Une longue piste de démonstration</h1>
            </div>
            <div class="detail-badges">
              <AlbumFormatBadges formats={[variants[1]!]}>
                <TrackAuthenticityBadges
                  analyses={[
                    {
                      source: "flaccompagnon",
                      stale,
                      source_data: {
                        analyses_run: ["authenticity"],
                        detections: {
                          summary: "Flagged",
                          upscaling: true,
                          upsampling: true,
                          transcoding: true,
                        },
                      },
                    },
                  ]}
                />
              </AlbumFormatBadges>
            </div>
          </div>
        )}
      </For>
    </div>
  ),
  play: ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll(".format-example")];
    expect(
      rows.map((row) =>
        [...row.querySelectorAll(".phemios-status")].map((badge) => badge.textContent),
      ),
    ).toEqual([
      ["FLAC", "Hi-Res", "Upscaled", "Upsampled", "Transcoded"],
      ["FLAC", "Hi-Res"],
    ]);
    for (const row of rows) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      const title = row.querySelector("h1")!.getBoundingClientRect();
      for (const badge of row.querySelectorAll(".phemios-status"))
        expect(badge.getBoundingClientRect().top).toBeGreaterThanOrEqual(title.bottom);
    }
    canvasElement.dataset.trackAnalysisBadgesChecked = "passed";
  },
};

export const MixedCharacteristics: Story = {
  args: {
    formats: [
      { container: "flac", codec: "flac", sample_rate: 48000, bit_depth: 16 },
      { container: "flac", codec: "flac", sample_rate: 48000, bit_depth: 24 },
      { container: "wav", codec: "pcm", sample_rate: 44100, bit_depth: 24 },
      { container: "wav", codec: "pcm", sample_rate: 192000, bit_depth: 24 },
    ],
  },
  render: (args) => (
    <div class="album-edition-line">
      <span>2026</span>
      <AlbumFormatBadges formats={args.formats} />
    </div>
  ),
  play: ({ canvasElement }) => {
    const badges = [...canvasElement.querySelectorAll(".phemios-status")];
    expect(badges.map((badge) => badge.textContent)).toEqual(["FLAC", "WAV", "PCM", "Hi-Res"]);
    expect(badges[0]).toHaveAttribute("title", "FLAC · 48 kHz / 16 bits ; FLAC · 48 kHz / 24 bits");
    expect(badges[3]?.getAttribute("title")).toContain("WAV · 192 kHz / 24 bits");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.mixedBadgesChecked = "passed";
  },
};
