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
