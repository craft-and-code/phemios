import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { MusicEntityView } from "../../../src/components/MusicEntityView";
import { TrackHero } from "../../../src/components/TrackHero";

export default { title: "Catalog/RecordingHero" } satisfies Meta;
const title = "Les derniers horizons et la traversée des grandes plaines du Nord";
export const HeaderAndActions: StoryObj = {
  render: () => {
    const [selected, setSelected] = createSignal(false);
    return (
      <div>
        <MusicEntityView
          kind="recording"
          entity={{ reference: "recording:example", title, mbid: null, groups: [] }}
          recordingAlbum={{ reference: "release:example", title: "Horizons" }}
          recordingCover={
            <div class="detail-cover-actions">
              <a href="#/album/release%3Aexample">
                <div class="artwork" data-palette="1" style={{ "aspect-ratio": "1" }}>
                  Horizons
                </div>
              </a>
              <ListenLaterButtonView
                title={title}
                selected={selected()}
                onToggle={async () => {
                  setSelected(!selected());
                }}
              />
              <CoverPlayView reference="track:example" title={title} onPlay={async () => {}} />
              <QueueAppendView
                reference="track:example"
                title={title}
                class="cover-play play-action cover-queue-append"
                onAppend={async () => 1}
              />
            </div>
          }
        />
        <article class="page track-page" data-recording-header-reference>
          <TrackHero
            title={title}
            cover={
              <div class="detail-cover-actions">
                <div class="artwork" data-palette="1" style={{ "aspect-ratio": "1" }}>
                  Horizons
                </div>
              </div>
            }
          >
            {null}
          </TrackHero>
        </article>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const article = canvasElement.querySelector(".music-entity-page")!;
    const reference = canvasElement.querySelector("[data-recording-header-reference]")!;
    const cover = article.querySelector(".detail-cover-actions");
    expect(cover).not.toBeNull();
    await waitFor(() => expect(cover!.getBoundingClientRect().width).toBeGreaterThan(0));
    const controls = cover!.querySelectorAll("button");
    expect(controls).toHaveLength(3);
    await userEvent.hover(cover!);
    const play = cover!.querySelector<HTMLElement>("[data-play-reference]")!;
    play.focus();
    expect(play).toHaveAttribute("data-play-reference", "track:example");
    for (const control of controls) {
      expect(control.getBoundingClientRect().width).toBeCloseTo(
        Math.max(30, Math.min(48, cover!.getBoundingClientRect().width * 0.16)),
        0,
      );
      expect(getComputedStyle(control).opacity).toBe("1");
    }

    const originalCover = reference.querySelector(".detail-cover-actions")!;
    expect(cover!.getBoundingClientRect().width).toBeCloseTo(
      originalCover.getBoundingClientRect().width,
      0,
    );
    expect(cover!.getBoundingClientRect().height).toBeCloseTo(
      originalCover.getBoundingClientRect().height,
      0,
    );
    const h1 = article.querySelector("h1")!,
      originalH1 = reference.querySelector("h1")!;
    const label = article.querySelector(".eyebrow")!,
      originalLabel = reference.querySelector(".eyebrow")!;
    for (const [actual, expected] of [
      [h1, originalH1],
      [label, originalLabel],
    ]) {
      expect(getComputedStyle(actual!).fontSize).toBe(getComputedStyle(expected!).fontSize);
      expect(getComputedStyle(actual!).fontFamily).toBe(getComputedStyle(expected!).fontFamily);
    }
    const hero = article.querySelector(".track-hero")!,
      originalHero = reference.querySelector(".track-hero")!;
    expect(h1.getBoundingClientRect().left - hero.getBoundingClientRect().left).toBeCloseTo(
      originalH1.getBoundingClientRect().left - originalHero.getBoundingClientRect().left,
      0,
    );
    expect(h1.getBoundingClientRect().top - hero.getBoundingClientRect().top).toBeCloseTo(
      originalH1.getBoundingClientRect().top - originalHero.getBoundingClientRect().top,
      0,
    );
    const canvas = within(article as HTMLElement);
    const album = canvas.getByRole("link", { name: "Ouvrir l’album Horizons" });
    const relations = canvas.getByRole("link", { name: "Explorer dans Relations" });
    expect(album).toHaveAttribute("href", "#/album/release%3Aexample");
    expect(relations).toHaveAttribute("href", "#/relations?ref=recording%3Aexample");
    expect(relations.querySelector("svg")).not.toBeNull();
    expect(album.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      h1.getBoundingClientRect().bottom + 12,
    );
    expect(album.getBoundingClientRect().left).toBeCloseTo(h1.getBoundingClientRect().left, 0);
    expect(relations.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      album.getBoundingClientRect().bottom + 4,
    );
    expect(relations.getBoundingClientRect().left).toBeCloseTo(
      album.getBoundingClientRect().left,
      0,
    );
    expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
    await userEvent.click(
      canvas.getByRole("button", { name: `Ajouter ${title} à À écouter plus tard` }),
    );
    expect(
      canvas.getByRole("button", { name: `Retirer ${title} de À écouter plus tard` }),
    ).toHaveAttribute("aria-pressed", "true");
    canvasElement.dataset.recordingHeroChecked = "passed";
  },
};
export const Narrow: StoryObj = {
  ...HeaderAndActions,
  decorators: [
    (Story) => (
      <div style={{ width: "350px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const MissingMedia: StoryObj = {
  render: () => (
    <MusicEntityView
      kind="recording"
      entity={{
        reference: "recording:unknown",
        title: "Un enregistrement sans fichier associé",
        mbid: null,
        groups: [],
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("link", { name: /Ouvrir l’album/ })).toBeNull();
    expect(canvas.getByRole("link", { name: "Explorer dans Relations" })).toBeVisible();
    const frame = canvasElement.querySelector(".recording-artwork-placeholder")!;
    const icon = frame.querySelector("svg")!.getBoundingClientRect(),
      bounds = frame.getBoundingClientRect();
    expect(Math.abs((icon.left + icon.right - bounds.left - bounds.right) / 2)).toBeLessThan(1);
    expect(Math.abs((icon.top + icon.bottom - bounds.top - bounds.bottom) / 2)).toBeLessThan(1);
    expect(canvasElement.querySelectorAll(".detail-cover-actions button")).toHaveLength(0);
    canvasElement.dataset.recordingMissingMediaChecked = "passed";
  },
};
