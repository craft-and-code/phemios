import { describe, expect, it } from "vitest";
import { parseEditionComparison } from "./edition-comparison";

const references = ["release:first", "release:second"] as const;
const track = (position: number) => ({
  title: "Same title",
  disc_no: 1,
  track_no: position,
  album_position: position,
  duration_ms: 5000,
});
function response() {
  return {
    editions: references.map((reference, i) => ({
      reference,
      formats: [
        { container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 16, channels: 2 },
      ],
      total: i + 1,
      current: 0,
      loudness_lufs: null,
      true_peak_dbtp: null,
    })),
    rows: [
      [track(1), track(2)],
      [null, track(1)],
    ],
  };
}
describe("Aède edition comparison", () => {
  it("preserves server alignment, gaps and original positions", () => {
    const data = parseEditionComparison(response(), references);
    expect(data.rows.map(([left, right]) => [left?.album_position, right?.album_position])).toEqual(
      [
        [1, 2],
        [undefined, 1],
      ],
    );
    expect(data.editions[1].formats[0]?.channels).toBe(2);
  });
  it("rejects a different pair, partial track lists or duplicated placements", () => {
    const raw = response();
    expect(() => parseEditionComparison(raw, [references[1], references[0]])).toThrow();
    expect(() =>
      parseEditionComparison({ ...raw, rows: raw.rows.slice(0, 1) }, references),
    ).toThrow();
    expect(() =>
      parseEditionComparison(
        {
          ...raw,
          rows: [
            [track(1), track(1)],
            [null, track(1)],
          ],
        },
        references,
      ),
    ).toThrow();
  });
});
