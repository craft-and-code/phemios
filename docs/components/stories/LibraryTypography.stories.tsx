import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal } from "solid-js";
import { HistoryTrackRow } from "../../../src/components/HistoryTrackRow";
import { ArtistPlaybackSummary } from "../../../src/components/ArtistPlaybackSummary";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { PlaybackActionsView } from "../../../src/components/PlaybackActionsView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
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

export const CompactHistory: Story = {
  render: () => (
    <section class="history-page" style={{ width: "200px", "max-width": "100%" }}>
      <div class="history-results">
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
            onPlay={() => {}}
            actions={
              <PlaybackActionsView
                class="history-play"
                append={
                  <QueueAppendView
                    reference="track:one"
                    title="Les heures bleues"
                    class="cover-play history-play"
                    onAppend={async () => 1}
                  />
                }
                play={
                  <CoverPlayView
                    reference="track:one"
                    title="Les heures bleues"
                    class="history-play"
                    variant="row"
                    onPlay={async () => {}}
                  />
                }
              />
            }
          />
        </ul>
      </div>
    </section>
  ),
  play: ({ canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>(".history-row")!;
    const title = row.querySelector(".history-title")!.getBoundingClientRect();
    const visit = row.querySelector(".history-visit")!.getBoundingClientRect();
    const actions = row.querySelector(".media-actions")!.getBoundingClientRect();
    expect(title.width).toBeCloseTo(row.clientWidth, 0);
    expect(visit.top).toBeGreaterThan(title.bottom);
    expect(actions.top).toBeGreaterThan(visit.bottom);
    expect(actions.right).toBeCloseTo(row.getBoundingClientRect().right, 0);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    canvasElement.dataset.historyCompactChecked = "passed";
  },
};
