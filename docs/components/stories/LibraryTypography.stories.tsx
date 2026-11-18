import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal, For } from "solid-js";
import { Pagination } from "../../../src/components/Pagination";
import { TrackPageSize } from "../../../src/components/TrackPageSize";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { HistoryNowPlaying } from "../../../src/components/HistoryNowPlaying";
import { createTimedLyricPlayback, type Lyrics } from "../../../src/library/lyrics";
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
        <StickyHeader>
          <div class="personal-selection-actions history-selection-actions">
            <TrackPageSize value={50} sizes={[25, 50, 100, 200]} onChange={() => {}} />
            <div class="history-reset">
              <button type="button">Réinitialiser l’historique</button>
            </div>
          </div>
        </StickyHeader>
        <ul class="personal-list">
          <HistoryTrackRow
            row={{
              track: "track:one",
              title: "Les heures bleues",
              artist: "Camille Laurent",
              artists: [{ reference: "artist:camille", name: "Camille Laurent" }],
              album: "Lumières du soir et autres histoires de passage",
              at: 1700000000,
              ms_played: 60000,
              position_ms: null,
              completed: false,
              release: "release:lumieres",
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
    const controls = canvasElement.querySelector(".history-selection-actions")!;
    const size = controls.querySelector(".track-page-size")!.getBoundingClientRect();
    const reset = controls.querySelector(".history-reset")!.getBoundingClientRect();
    expect(size.left).toBeCloseTo(controls.getBoundingClientRect().left);
    expect(reset.right).toBeCloseTo(controls.getBoundingClientRect().right);
    const artist = c.getByText("Camille Laurent", { exact: true }).getBoundingClientRect();
    const album = c
      .getByText("Lumières du soir et autres histoires de passage", { exact: true })
      .getBoundingClientRect();
    expect(artist.top).toBeLessThan(album.top);
    expect(artist.left).toBeCloseTo(album.left);
    const titleBox = title.getBoundingClientRect();
    const artistText = document.createRange();
    artistText.selectNodeContents(c.getByText("Camille Laurent", { exact: true }));
    expect(titleBox.left - artistText.getBoundingClientRect().right).toBeCloseTo(16, 0);
    const titleText = document.createRange();
    titleText.selectNodeContents(title.querySelector("span")!);
    expect(
      Math.abs(
        titleText.getBoundingClientRect().bottom - artistText.getBoundingClientRect().bottom,
      ),
    ).toBeLessThanOrEqual(1);
    expect(album.top).toBeGreaterThan(titleBox.bottom);
    expect(album.right).toBeGreaterThan(titleBox.left);

    expect(getComputedStyle(visit).textAlign).toBe("right");
    const lines = [...visit.querySelectorAll("small")].map((e) => e.getBoundingClientRect());
    expect(Math.abs(lines[0]!.right - lines[1]!.right)).toBeLessThan(1);
    const hit = (element: HTMLElement) => {
      const box = element.getBoundingClientRect();
      return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    };
    for (const [name, href] of [
      ["Camille Laurent", "#/artist/artist%3Acamille"],
      ["Lumières du soir et autres histoires de passage", "#/album/release%3Alumieres"],
    ] as const) {
      const link = c.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(hit(link)).toBe(link);
    }
    const play = c.getByRole("button", { name: "Lire Les heures bleues" });
    expect(hit(play)?.closest("button")).toBe(play);
    expect(hit(visit as HTMLElement)).toBe(title);
    await userEvent.click(hit(visit as HTMLElement)!);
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
              artist: "Camille Laurent",
              album: "Lumières du soir",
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

export const ScrollableHistory: Story = {
  render: () => {
    const [offset, setOffset] = createSignal(0);
    const [lyrics, setLyrics] = createSignal<Lyrics>({
      source: "test",
      synced: true,
      lines: [{ at_ms: 10000, text: "Une lumière" }],
    });
    const words = createTimedLyricPlayback(lyrics, () => 15000);
    return (
      <section
        class="page result-page personal-page history-page"
        style={{ height: "450px", width: "680px", "max-width": "100%", "min-height": "0" }}
      >
        <HistoryNowPlaying
          item={{
            reference: "track:echo",
            title: "Écho",
            artist: "Camille Laurent",
            album: {
              reference: "release:lumieres",
              title: "Lumières du soir",
              artist: "artist:camille",
              year: null,
              compilation: false,
              tags: [],
            },
            number: 1,
            albumTotal: 1,
          }}
          paused={false}
          disabled={false}
          onResume={() => {}}
          lyric={words.cue()?.text}
        />
        <div class="history-results">
          <ul class="personal-list">
            <For each={Array.from({ length: 8 }, (_, index) => index)}>
              {(index) => (
                <HistoryTrackRow
                  row={{
                    track: "track:example",
                    title: "Piste " + String(1 + offset() + index),
                    artist: "Camille Laurent",
                    album: "Lumières du soir",
                    at: 1700000000,
                    ms_played: 60000,
                    completed: true,
                    release: null,
                  }}
                  disabled={false}
                  onPlay={() => {}}
                  actions={
                    <CoverPlayView
                      reference="track:example"
                      title="Exemple"
                      variant="row"
                      class="history-play"
                      onPlay={async () => {}}
                    />
                  }
                />
              )}
            </For>
          </ul>
        </div>
        <Pagination offset={offset()} size={8} count={8} total={16} onOffset={setOffset} />
        <button
          type="button"
          onClick={() =>
            setLyrics({
              source: "test",
              synced: true,
              lines: [{ at_ms: 10000, text: "Une lumière\nLe jour se lève" }],
            })
          }
        >
          Paroles sur deux lignes
        </button>
        <button type="button" onClick={() => setLyrics({ ...lyrics(), synced: false })}>
          Paroles non synchronisées
        </button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const active = canvas.getByText("Écoute en cours");
    const currentLinks = within(canvasElement.querySelector(".history-current")!);
    expect(currentLinks.getByRole("link", { name: "Camille Laurent" })).toHaveAttribute(
      "href",
      "#/artist/artist%3Acamille",
    );
    expect(currentLinks.getByRole("link", { name: "Lumières du soir" })).toHaveAttribute(
      "href",
      "#/album/release%3Alumieres",
    );
    const scroller = canvasElement.querySelector<HTMLElement>(".history-results")!;
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    expect(
      scroller.getBoundingClientRect().right -
        scroller.querySelector(".history-row")!.getBoundingClientRect().right,
    ).toBeGreaterThanOrEqual(12);
    const initial = active.getBoundingClientRect().top;
    scroller.scrollTop = 80;
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(active.getBoundingClientRect().top).toBeCloseTo(initial);
    await userEvent.click(canvas.getByRole("button", { name: "Suivant" }));
    expect(canvas.getByText("Écoute en cours")).toBe(active);
    expect(canvas.getByRole("button", { name: "Piste 9" })).toBeInTheDocument();
    const lyric = canvas.getByText("Une lumière");
    const current = lyric.parentElement!;
    const before = current.getBoundingClientRect();
    if (before.width > 550)
      expect(lyric.getBoundingClientRect().width).toBeLessThan(before.width / 2);
    await userEvent.click(canvas.getByRole("button", { name: "Paroles sur deux lignes" }));
    expect(current).toHaveTextContent("Le jour se lève");
    expect(current.getBoundingClientRect().height).toBeCloseTo(before.height);
    await userEvent.click(canvas.getByRole("button", { name: "Paroles non synchronisées" }));
    expect(lyric).not.toBeInTheDocument();
    scroller.scrollTop = 0;
    canvasElement.dataset.historyScrollChecked = "passed";
  },
};

export const ScrollableHistoryNarrow: Story = {
  ...ScrollableHistory,
  decorators: [
    (Story) => (
      <div style={{ width: "410px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
