import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal } from "solid-js";
import { HistoryTrackRow } from "../../../src/components/HistoryTrackRow";
import { ArtistPlaybackSummary } from "../../../src/components/ArtistPlaybackSummary";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
const meta = { title: "Library/ReadingGeometry" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const HistoryAndArtist: Story = {
  render: () => {
    const [played, setPlayed] = createSignal(0);
    return (
      <>
        <section class="artist-content">
          <section class="biography">
            <h2>Biographie</h2>
            <p>Fictional artist biography ending here.</p>
          </section>
          <ArtistPlaybackSummary
            reference="track:one"
            number={1}
            title="Les heures bleues"
            album="Traversées"
            paused={false}
            bars={<span>▂▅▃</span>}
          />
        </section>
        <ul class="personal-list">
          <HistoryTrackRow
            row={{
              track: "track:one",
              title: "Les heures bleues",
              at: 1700000000,
              ms_played: 60000,
              position_ms: null,
              completed: false,
              release: null,
            }}
            disabled={false}
            onPlay={() => setPlayed(played() + 1)}
            actions={
              <CoverPlayView
                reference="track:one"
                title="Les heures bleues"
                class="history-play"
                variant="row"
                onPlay={async () => {
                  setPlayed(played() + 1);
                }}
              />
            }
          />
        </ul>
        <output aria-label="Lectures">{played()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const biography = canvasElement.querySelector(".biography")!.getBoundingClientRect();
    const summary = canvasElement.querySelector(".artist-playing")!.getBoundingClientRect();
    expect(summary.top - biography.bottom).toBeGreaterThanOrEqual(24);
    const title = canvasElement.querySelector(".history-title")!;
    expect(parseFloat(getComputedStyle(title).fontSize)).toBeGreaterThanOrEqual(16);
    const visit = canvasElement.querySelector(".history-visit")!;
    expect(getComputedStyle(visit).textAlign).toBe("right");
    const lines = [...visit.querySelectorAll("small")].map((e) => e.getBoundingClientRect());
    expect(Math.abs(lines[0]!.right - lines[1]!.right)).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Les heures bleues" }));
    expect(c.getByLabelText("Lectures")).toHaveTextContent("1");
    canvasElement.dataset.readingGeometryChecked = "passed";
  },
};
