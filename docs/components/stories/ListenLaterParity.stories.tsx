import { For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent } from "storybook/test";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
import { DetailTitle } from "../../../src/components/DetailTitle";
const meta = {
  title: "Controls/ListenLaterParity",
  component: ListenLaterButtonView,
  args: { title: "Horizons", selected: false, onToggle: async () => {} },
  render: (args) => (
    <div style={{ display: "flex", "flex-wrap": "wrap", gap: "20px" }}>
      <For each={[180, 360, 560]}>
        {(size) => (
          <div style={{ width: `${size}px`, "max-width": "100%" }}>
            <AlbumCardView
              href="#fictional"
              title="Horizons"
              year={2026}
              artwork={
                <div class="artwork" style={{ "aspect-ratio": "1", background: "#36504d" }} />
              }
              actions={
                <>
                  <CoverPlayView
                    reference="release:fixture"
                    title="Horizons"
                    onPlay={async () => {}}
                  />
                  <ListenLaterButtonView {...args} />
                </>
              }
            />
          </div>
        )}
      </For>
    </div>
  ),
} satisfies Meta<typeof ListenLaterButtonView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const MirroredControls: Story = {
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    for (const card of canvasElement.querySelectorAll<HTMLElement>(".album-card")) {
      const play = card.querySelector<HTMLElement>("[data-play-reference]")!,
        bookmark = card.querySelector<HTMLElement>(".cover-listen-later")!,
        cover = card.querySelector(".album-cover")!.getBoundingClientRect();
      expect(getComputedStyle(play).opacity).toBe(getComputedStyle(bookmark).opacity);
      await userEvent.hover(card);
      play.focus();
      const p = play.getBoundingClientRect(),
        b = bookmark.getBoundingClientRect();
      expect(p.width).toBe(b.width);
      expect(p.height).toBe(b.height);
      expect(p.right).toBe(b.right);
      expect(Math.abs(p.top - cover.top - (cover.bottom - b.bottom))).toBeLessThan(1);
      expect(p.bottom).toBeLessThan(b.top);
      expect(getComputedStyle(play).backgroundColor).toBe(
        getComputedStyle(bookmark).backgroundColor,
      );
      expect(getComputedStyle(play).opacity).toBe("1");
      expect(getComputedStyle(bookmark).opacity).toBe("1");
      play.blur();
      await userEvent.unhover(card);
    }
    canvasElement.dataset.listenLaterChecked = "passed";
  },
};
export const AlbumHeading: Story = {
  render: (args) => (
    <article class="page album-page" style={{ "--detail-panel-width": "720px" }}>
      <For
        each={[
          "I",
          "Horizons — Un très long titre avec un nom sans espaces " + "Exemple".repeat(20),
        ]}
      >
        {(title) => (
          <div class="album-hero">
            <div class="detail-cover-actions">
              <div class="artwork" style={{ "aspect-ratio": "1", background: "#36504d" }} />
            </div>
            <div class="detail-hero-text">
              <div class="album-eyebrow-row">
                <p class="eyebrow">ALBUM</p>
                <ListenLaterButtonView {...args} placement="header" />
              </div>
              <DetailTitle title={title} />
              <div class="detail-badges">
                <span class="source-badge">Local</span>
              </div>
              <p class="album-edition-line">
                <a href="#/artist/artist%3Afixture">Camille Laurent</a>
                <span>·</span>
                <button type="button" class="metadata-link">
                  2026
                </button>
                <AlbumFormatBadges
                  formats={[
                    {
                      container: "flac",
                      codec: "flac",
                      sample_rate: 44100,
                      bit_depth: 16,
                    },
                  ]}
                />
              </p>
            </div>
          </div>
        )}
      </For>
      <section class="annotation-panel">
        <h2>Annotations de l’album</h2>
      </section>
      <section class="album-tracks">
        <div class="section-heading">
          <h2>Pistes · Durée totale 4:34:10</h2>
          <div class="detail-export-actions">
            <button>Exporter</button>
          </div>
        </div>
        <ol class="track-list">
          <li>Première piste</li>
        </ol>
      </section>
      <section class="album-analysis-jobs">
        <div class="section-heading">
          <h2>Analyse de l’album</h2>
          <div class="detail-export-actions">
            <button>Télécharger</button>
          </div>
        </div>
        <div class="job-controls">Résultats</div>
      </section>
    </article>
  ),
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const tracks = canvasElement
      .querySelector(".album-tracks .track-list")!
      .getBoundingClientRect();
    const analysis = canvasElement
      .querySelector(".album-analysis-jobs .job-controls")!
      .getBoundingClientRect();
    expect(tracks.width).toBeLessThanOrEqual(721);
    expect(tracks.right).toBeCloseTo(analysis.right, 0);
    for (const actions of canvasElement.querySelectorAll(".detail-export-actions"))
      expect(actions.getBoundingClientRect().right).toBeCloseTo(tracks.right, 0);
    for (const hero of canvasElement.querySelectorAll(".album-hero")) {
      const frame = hero.getBoundingClientRect(),
        text = hero.querySelector(".detail-hero-text")!.getBoundingClientRect();
      const caption = hero.querySelector(".eyebrow")!.getBoundingClientRect(),
        button = hero.querySelector(".cover-listen-later")!.getBoundingClientRect();
      const action = hero.querySelector<HTMLElement>(".cover-listen-later")!;
      expect(frame.right).toBeCloseTo(tracks.right, 0);
      expect(hero.querySelector(".relations-entry")).toBeNull();
      const edition = hero.querySelector(".album-edition-line")!;
      const source = hero.querySelector(".detail-badges")!.getBoundingClientRect();
      const titleBounds = hero.querySelector("h1")!.getBoundingClientRect();
      expect(source.top - titleBounds.bottom).toBeLessThanOrEqual(8);
      expect(edition.getBoundingClientRect().top - source.bottom).toBeLessThanOrEqual(8);
      const year = edition.querySelector("button")!.getBoundingClientRect();
      const format = edition.querySelector(".album-format-badges")!.getBoundingClientRect();
      expect(edition).toHaveTextContent("Camille Laurent");
      expect(edition).toHaveTextContent("2026FLACQualité CD");
      if (text.width >= 280) {
        expect(format.left).toBeGreaterThan(year.right);
        expect(Math.abs(format.y + format.height / 2 - year.y - year.height / 2)).toBeLessThan(1);
      }
      expect(edition.scrollWidth).toBeLessThanOrEqual(edition.clientWidth);
      expect(button.width).toBeGreaterThanOrEqual(40);
      expect(action.querySelector("svg")!.getBoundingClientRect().width).toBeGreaterThanOrEqual(22);
      const resting = getComputedStyle(action).backgroundColor;
      await userEvent.hover(action);
      action.focus();
      const swatch = document.createElement("span");
      swatch.style.color = "var(--accent)";
      hero.append(swatch);
      expect(getComputedStyle(action).backgroundColor).toBe(resting);
      expect(getComputedStyle(action).color).toBe(getComputedStyle(swatch).color);
      expect(getComputedStyle(action).borderTopColor).toBe(getComputedStyle(swatch).color);
      swatch.remove();
      action.blur();
      await userEvent.unhover(action);
      expect(Math.abs(text.right - frame.right)).toBeLessThan(1);
      expect(Math.abs(button.right - text.right)).toBeLessThan(1);
      expect(
        Math.abs(caption.top + caption.height / 2 - button.top - button.height / 2),
      ).toBeLessThan(1);
      expect(button.left - caption.right).toBeGreaterThanOrEqual(24);
      const heading = hero.querySelector("h1")!;
      expect(heading.scrollWidth).toBeLessThanOrEqual(text.width + 1);
      expect(text.left).toBeGreaterThanOrEqual(frame.left);
      expect(text.width).toBeGreaterThanOrEqual(Math.min(280, frame.width));
    }
    expect(canvasElement.querySelector(".annotation-panel .relations-entry")).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.listenLaterChecked = "passed";
  },
};
export const AlbumHeadingNarrow: Story = {
  ...AlbumHeading,
  decorators: [
    (Story) => (
      <div style={{ width: "390px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
