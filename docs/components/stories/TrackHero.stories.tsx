import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { TrackHero } from "../../../src/components/TrackHero";
import { TrackFileButton } from "../../../src/components/TrackFileButton";
import { TrackPosition } from "../../../src/components/TrackPosition";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { CircularPlaybackActionsView } from "../../../src/components/CircularPlaybackActionsView";
import { RelationsEntry } from "../../../src/components/RelationsEntry";
import { TrackDiscoveryLink } from "../../../src/components/TrackDiscoveryDialog";
import {
  CatalogueDisclosure,
  CatalogueDisclosureGroup,
} from "../../../src/components/CatalogueDisclosure";
import {
  TrackIdentification,
  SourceObservation,
} from "../../../src/components/CatalogueEvidenceView";

export default { title: "Catalog/TrackHero" } satisfies Meta;
export const ActionsAndMetadata: StoryObj = {
  render: () => {
    const [selected, setSelected] = createSignal(false);
    const [opened, setOpened] = createSignal(false);
    const [revealed, setRevealed] = createSignal(false);
    return (
      <article class="page track-page">
        <TrackHero
          title="Les derniers horizons et la traversée des grandes plaines du Nord"
          cover={
            <div class="detail-cover-actions">
              <a href="#/album/release%3Aexample">
                <div class="artwork" data-palette="1" style={{ "aspect-ratio": "1" }}>
                  <span>Horizons</span>
                </div>
              </a>
              <ListenLaterButtonView
                title="Horizons"
                selected={selected()}
                onToggle={async () => {
                  setSelected(!selected());
                }}
              />
              <CoverPlayView reference="release:example" title="Horizons" onPlay={async () => {}} />
              <QueueAppendView
                reference="release:example"
                title="Horizons"
                class="cover-play play-action cover-queue-append"
                onAppend={async () => 1}
              />
            </div>
          }
          actions={
            <>
              <RelationsEntry reference="track:example" buttonStyle />
              <TrackFileButton onReveal={() => setRevealed(true)} />
              <TrackDiscoveryLink reference="track:example" onOpen={() => setOpened(true)} />
              <a
                class="phemios-button"
                href="#/recording/recording%3Aexample?track=track%3Aexample"
              >
                Ouvrir la fiche Enregistrement
              </a>
            </>
          }
        >
          <p class="album-edition-line">
            <a class="album-artist-link" href="#/artist/artist%3Aexample">
              Les Cartographes
            </a>
          </p>
          <TrackPosition
            album={{ reference: "release:example", title: "Horizons" }}
            track={2}
            previous={{ reference: "track:first", title: "Ouverture" }}
            next={{ reference: "track:next", title: "Les routes du Nord" }}
          >
            {" "}
            <span class="track-metadata-badges">
              <AlbumFormatBadges
                formats={[{ container: "flac", codec: "flac", sample_rate: 96000, bit_depth: 24 }]}
              />
              <span class="source-badge">Local</span>
            </span>
          </TrackPosition>
          <CircularPlaybackActionsView
            play={
              <CoverPlayView
                reference="track:example"
                title="Horizons"
                variant="detail"
                onPlay={async () => {}}
              />
            }
            append={
              <QueueAppendView
                reference="track:example"
                title="Horizons"
                onAppend={async () => 1}
              />
            }
          />
        </TrackHero>
        <h2>Annotations de la piste</h2>
        <p>Étiquettes et notes personnelles</p>
        <CatalogueDisclosureGroup>
          <TrackIdentification
            identity={{ fingerprint: { data: "ExampleFingerprint", seconds: 120 }, acoustid: null }}
          />
          <CatalogueDisclosure class="catalogue-evidence" heading="Provenance de l’enrichissement">
            <div class="provenance-records">
              <SourceObservation
                claim={{
                  source: "musicbrainz",
                  source_id: "recording:example",
                  fetched_at: 1700000000,
                  confidence: "identified",
                  trusted: true,
                  review: null,
                  identity_conflict: false,
                  local_mbid: null,
                  facts_truncated: false,
                  facts: { title: "Horizons" },
                  differences: [],
                }}
              />
            </div>
          </CatalogueDisclosure>
        </CatalogueDisclosureGroup>
        <output aria-label="Discovery opened">{String(opened())}</output>
        <output aria-label="File revealed">{String(revealed())}</output>
      </article>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const canvas = within(canvasElement);
    const reveal = canvas.getByRole("button", {
      name: /Afficher dans le Finder|Afficher dans l’explorateur|Show in (Finder|file explorer)/,
    });
    expect(reveal.closest(".track-navigation-actions")).not.toBeNull();
    const revealBounds = reveal.getBoundingClientRect();
    reveal.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvas.getByLabelText("File revealed")).toHaveTextContent("true"));
    expect(reveal).toBeEnabled();
    expect(reveal.getBoundingClientRect().width).toBeCloseTo(revealBounds.width, 0);
    const hero = canvasElement.querySelector(".track-hero")!;
    const cover = hero.querySelector(".detail-cover-actions")!;
    await waitFor(() => expect(cover.getBoundingClientRect().width).toBeGreaterThan(0));
    await userEvent.hover(cover);
    const box = cover.getBoundingClientRect();
    const controls = cover.querySelectorAll("button");
    for (const control of controls) {
      const button = control.getBoundingClientRect();
      expect(button.width).toBeCloseTo(Math.max(30, Math.min(48, box.width * 0.16)), 0);
      expect(button.width).toBe(button.height);
      expect(button.right).toBeLessThanOrEqual(box.right);
      expect(control.querySelector("svg")!.getBoundingClientRect().width).toBeGreaterThanOrEqual(
        16,
      );
    }

    const bookmark = canvas.getByRole("button", { name: "Ajouter Horizons à À écouter plus tard" });
    expect(cover.contains(bookmark)).toBe(true);
    expect(box.right - bookmark.getBoundingClientRect().right).toBeCloseTo(8, 0);
    expect(box.bottom - bookmark.getBoundingClientRect().bottom).toBeCloseTo(8, 0);
    const facts = hero.querySelector(".detail-hero-text")!;
    const elements = [...facts.children];
    const rows = elements.map((e) => e.getBoundingClientRect());
    for (let index = 1; index < rows.length; index++)
      expect(rows[index]!.top - rows[index - 1]!.bottom).toBeCloseTo(
        elements[index]!.matches(".circular-play-actions") ? 12 : 4,
        0,
      );
    const position = facts.querySelector(".track-position")!;
    const playAdd = facts.querySelector(".circular-play-actions .queue-append")!;
    expect(
      playAdd.getBoundingClientRect().top - position.getBoundingClientRect().bottom,
    ).toBeCloseTo(6, 0);
    expect(position.querySelector(".album-format-badges")).not.toBeNull();
    expect(position.querySelector(".source-badge")).not.toBeNull();
    if (position.getBoundingClientRect().width >= 420) {
      const album = position.querySelector(".track-position-album")!.getBoundingClientRect();
      const badges = position.querySelector(".track-metadata-badges")!.getBoundingClientRect();
      const index = position.querySelector(".track-position-index")!.getBoundingClientRect();
      expect(Math.abs((badges.top + badges.bottom - album.top - album.bottom) / 2)).toBeLessThan(1);
      expect(badges.left - album.right).toBeCloseTo(12, 0);
      expect(index.top).toBeGreaterThanOrEqual(badges.bottom);
      expect(index.left).toBeCloseTo(album.left, 0);
    }
    const artistLine = facts.querySelector(".album-artist-link")!.getBoundingClientRect();
    const albumLine = position.querySelector(".track-position-album")!.getBoundingClientRect();
    const numberLine = position.querySelector(".track-position-number")!.getBoundingClientRect();
    const artistAlbumGap = albumLine.top - artistLine.bottom;
    const albumTrackGap = numberLine.top - albumLine.bottom;
    expect(artistAlbumGap).toBeLessThanOrEqual(5);
    expect(artistAlbumGap).toBeGreaterThanOrEqual(3);
    expect(albumTrackGap).toBeCloseTo(artistAlbumGap, 0);
    expect(numberLine.left).toBeCloseTo(albumLine.left, 0);
    const actions = canvasElement.querySelector(".track-navigation-actions")!;
    expect(actions.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      hero.getBoundingClientRect().bottom + 12,
    );
    for (const button of actions.querySelectorAll("a")) {
      expect(button.getBoundingClientRect().height).toBeCloseTo(
        actions.querySelector("a")!.getBoundingClientRect().height,
        0,
      );
      expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
        actions.getBoundingClientRect().right + 1,
      );
    }
    expect(actions.querySelector("a")!.querySelector("svg")).not.toBeNull();
    await userEvent.click(bookmark);
    await userEvent.hover(bookmark);
    expect(bookmark.querySelector(".cover-removal-icon")).toHaveClass("lucide-minus");
    const panels = [...canvasElement.querySelectorAll(".catalogue-disclosure-group > details")];
    expect(
      panels[1]!.getBoundingClientRect().top - panels[0]!.getBoundingClientRect().bottom,
    ).toBeCloseTo(8, 0);
    await userEvent.click(canvas.getByText("Provenance de l’enrichissement"));
    expect(canvas.getByText(/MusicBrainz/)).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: "Découvrir depuis cette piste" }));
    expect(canvas.getByLabelText("Discovery opened")).toHaveTextContent("true");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.click(
      canvas.getByRole("heading", {
        name: "Les derniers horizons et la traversée des grandes plaines du Nord",
      }),
    );
    await userEvent.hover(cover);
    canvasElement.dataset.trackHeroChecked = "passed";
  },
};
export const Narrow: StoryObj = {
  ...ActionsAndMetadata,
  decorators: [
    (Story) => (
      <div style={{ width: "350px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
