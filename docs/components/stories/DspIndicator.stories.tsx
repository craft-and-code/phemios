import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { DspIndicator } from "../../../src/components/DspIndicator";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
const meta = {
  title: "Media/DspIndicator",
  parameters: { layout: "padded" },
  render: () => (
    <section class="page album-page">
      <div class="detail-title">
        <h1>Example album</h1>
      </div>
      <div class="detail-badges">
        <AlbumFormatBadges
          formats={[{ container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 }]}
        />
        <DspIndicator reference="release:example" saved={false} global={true} bypassed={false} />
      </div>
      <p class="album-edition-line">Example Artist · 2001</p>
      <div class="detail-badges">
        <AlbumFormatBadges
          formats={[{ container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 }]}
        />
        <DspIndicator reference="release:example" saved={true} global={true} bypassed={false} />
      </div>
    </section>
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Compact: Story = {
  play: ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll(".detail-badges")];
    for (const row of rows) {
      const format = row.querySelector(".phemios-status")!.getBoundingClientRect(),
        indicator = row.querySelector(".album-dsp-indicator")!.getBoundingClientRect();
      expect(Math.abs(format.height - indicator.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(format.top - indicator.top)).toBeLessThanOrEqual(1);
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    }
    expect(canvasElement.querySelectorAll("a")[0]).toHaveAttribute(
      "title",
      "Réglages DSP globaux enregistrés ; ils ne sont pas spécifiques à cet album",
    );
    canvasElement.dataset.dspIndicatorChecked = "passed";
  },
};

/** Origin badges use SourceBadge's literal span without mounting native application state. */
export const AlbumMetadataLine: StoryObj<{ width: number; source: string; saved: boolean }> = {
  args: { width: 760, source: "Local", saved: true },
  render: (args) => (
    <section class="album-page" style={{ width: `${args.width}px`, "max-width": "100%" }}>
      <div class="detail-title">
        <h1>Une édition de démonstration avec un titre long</h1>
      </div>
      <p class="album-edition-line">
        <a class="album-artist-link" href="#/artist/artist%3Aexample">
          Atelier des Ondes
        </a>
        <span>·</span>
        <button class="metadata-link">2001</button>
        <AlbumFormatBadges
          formats={[{ container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 }]}
        />
        <span class="source-badge">{args.source}</span>
        <DspIndicator
          reference="release:example"
          saved={args.saved}
          global={false}
          bypassed={false}
        />
      </p>
    </section>
  ),
  play: ({ canvasElement, args }) => {
    const section = canvasElement.querySelector<HTMLElement>(".album-page")!;
    const row = section.querySelector(".album-edition-line")!;
    const year = row.querySelector("button")!.getBoundingClientRect();
    const title = section.querySelector("h1")!.getBoundingClientRect();
    for (const badge of section.querySelectorAll(
      ".source-badge, .album-dsp-indicator, .phemios-status",
    )) {
      const box = badge.getBoundingClientRect();
      expect(row.contains(badge)).toBe(true);
      expect(box.top).toBeGreaterThanOrEqual(title.bottom);
      if (args.width >= 760)
        expect(Math.abs((box.top + box.bottom - year.top - year.bottom) / 2)).toBeLessThan(1);
    }
    if (args.width >= 760) {
      const source = row.querySelector(".source-badge")!.getBoundingClientRect();
      const formats = row.querySelector(".album-format-badges")!.getBoundingClientRect();
      expect(source.left - formats.right).toBeGreaterThanOrEqual(12);
      const dsp = row.querySelector(".album-dsp-indicator");
      if (dsp) expect(dsp.getBoundingClientRect().left - source.right).toBeGreaterThanOrEqual(12);
    }
    expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth + 1);
    canvasElement.dataset.albumMetadataLineChecked = "passed";
  },
};
export const AlbumMetadataLineNarrow: StoryObj<{ width: number; source: string; saved: boolean }> =
  {
    ...AlbumMetadataLine,
    args: { width: 270, source: "Local", saved: true },
  };

export const AlbumMetadataLineServer: StoryObj<{ width: number; source: string; saved: boolean }> =
  {
    ...AlbumMetadataLine,
    args: { width: 760, source: "Serveur", saved: true },
  };
export const AlbumMetadataLineWithoutDsp: StoryObj<{
  width: number;
  source: string;
  saved: boolean;
}> = {
  ...AlbumMetadataLine,
  args: { width: 760, source: "Local", saved: false },
};
