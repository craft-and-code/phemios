import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { createSignal } from "solid-js";
import { MediaSeekTimeline } from "../../../src/components/MediaSeekTimeline";
import { PlaybackVideoView } from "../../../src/components/PlaybackVideoView";
import { AlbumVideosView } from "../../../src/components/AlbumVideosView";
import { HistoryExternalRow } from "../../../src/components/HistoryExternalRow";

const meta = {
  title: "Media/AlbumVideos",
  component: AlbumVideosView,
  args: {
    items: [
      {
        id: "0000000000000001",
        selection_key: "0000000000000001",
        name: "02 Les lumières de la ville.m4v",
        bytes: 800,
        duration_ms: 269_960,
      },
      {
        id: "0000000000000002",
        selection_key: "0000000000000002",
        name: "03 Retour sous la pluie.m4v",
        bytes: 900,
        duration_ms: 356_000,
      },
      {
        id: "0000000000000003",
        selection_key: "0000000000000003",
        name: "04 Un titre plus long, enregistré en public.m4v",
        bytes: 950,
        duration_ms: 343_880,
      },
    ],
    audioCount: 1,
    excluded: [],
    onToggle: fn(),
    onSelect: fn(),
  },
} satisfies Meta<typeof AlbumVideosView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BonusVideos: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(canvas.getByRole("heading", { name: "Vidéos", level: 2 })).toBeVisible();
    expect(canvas.getByLabelText("Durée totale")).toBeVisible();
    expect(canvas.getByLabelText("Poids des vidéos")).toBeVisible();
    expect(rows.map((row) => row.querySelector(".track-number")?.textContent)).toEqual([
      "2.",
      "3.",
      "4.",
    ]);
    expect(
      rows.every((row) =>
        row.querySelector(".track-actions .media-actions button.cover-play.track-play"),
      ),
    ).toBe(true);
    expect(canvas.getAllByRole("checkbox")).toHaveLength(3);
    expect(canvas.getAllByRole("button", { name: /^Lire / })).toHaveLength(3);
    const play = canvas.getAllByRole("button", { name: /^Lire / })[0]!;
    const resting = getComputedStyle(play).backgroundColor;
    canvas.getByRole("button", { name: "Les lumières de la ville" }).focus();
    await userEvent.tab();
    expect(play).toHaveFocus();
    expect(getComputedStyle(play).backgroundColor).toBe(resting);
    await userEvent.click(canvas.getAllByRole("checkbox")[1]!);
    expect(args.onToggle).toHaveBeenCalledWith(1);
    const times = ["4:29", "5:56", "5:43"].map((text) => canvas.getByText(text));
    const right = times[0]!.getBoundingClientRect().right;
    expect(times.every((time) => Math.abs(time.getBoundingClientRect().right - right) < 1)).toBe(
      true,
    );
    expect(canvasElement.querySelector("video")).toBeNull();
    const first = canvas.getByRole("button", { name: "Les lumières de la ville" });
    await userEvent.click(first);
    expect(args.onSelect).toHaveBeenCalledWith(0);
    expect(canvas.queryByRole("dialog")).toBeNull();
    canvasElement.dataset.albumVideosChecked = "passed";
  },
};

export const InlinePlayback: Story = {
  render: () => (
    <section
      class="playback-page is-video"
      style={{ height: "min(70dvh, 600px)", "min-height": "0" }}
    >
      <div class="playback-main">
        <div class="playback-stage">
          <PlaybackVideoView
            title="Une nuit sous les lumières de la ville"
            artist={<a href="#/artist/fiction">Camille Laurent</a>}
            artwork={<div class="artwork" role="img" aria-label="Pochette du disque" />}
          >
            <video playsinline aria-label="Une nuit sous les lumières de la ville" />
          </PlaybackVideoView>
        </div>
      </div>
    </section>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const playback = canvas.getByRole("region", { name: "Lecture vidéo" });
    const cover = canvas.getByRole("img");
    const title = canvas.getByRole("heading", { level: 1 });
    const video = playback.querySelector("video")!;
    expect(canvas.queryByRole("dialog")).toBeNull();
    expect(canvas.getByRole("link", { name: "Camille Laurent" })).toBeVisible();
    expect(playback.querySelector(".scene-controls")).toBeNull();
    expect(video.controls).toBe(false);
    expect(cover.getBoundingClientRect().right).toBeLessThan(title.getBoundingClientRect().left);
    expect(title.getBoundingClientRect().bottom).toBeLessThan(video.getBoundingClientRect().top);
    expect(video.getBoundingClientRect().right).toBeLessThanOrEqual(
      playback.getBoundingClientRect().right + 1,
    );
    expect(getComputedStyle(video).borderTopWidth).toBe("0px");
    canvasElement.dataset.inlinePlaybackChecked = "passed";
  },
};

export const LoadingPlayback: Story = {
  render: () => (
    <PlaybackVideoView
      title="Une nuit sous les lumières de la ville"
      artwork={null}
      artist="Camille Laurent"
      loading
      progress={0}
    >
      {null}
    </PlaybackVideoView>
  ),
  play: ({ canvasElement }) => {
    const progress = within(canvasElement).getByRole("progressbar", {
      name: "Chargement de la vidéo",
    });
    expect(progress).toBeVisible();
    expect(progress).not.toHaveAttribute("value");
    canvasElement.dataset.loadingPlaybackChecked = "passed";
  },
};

export const PreparingCompatibility: Story = {
  render: () => (
    <PlaybackVideoView
      title="Une nuit sous les lumières de la ville"
      artwork={null}
      artist="Camille Laurent"
      loading
      loadingLabel="Préparation d’une version compatible…"
    >
      {null}
    </PlaybackVideoView>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status");
    const progress = canvas.getByRole("progressbar", { name: status.textContent! });
    expect(status).toBeVisible();
    expect(progress).toBeVisible();
    expect(progress).not.toHaveAttribute("value");
    expect(status.getBoundingClientRect().bottom).toBeLessThan(
      progress.getBoundingClientRect().top,
    );
    canvasElement.dataset.compatibilityChecked = "passed";
  },
};

export const FullScreenMetadata: Story = {
  render: () => {
    const [expanded, setExpanded] = createSignal(false);
    return (
      <section
        class="playback-page is-video"
        style={{ height: "min(70dvh, 600px)", "min-height": "0" }}
      >
        <div class="playback-main">
          <button type="button" onClick={() => setExpanded(!expanded())}>
            {expanded() ? "Quitter le plein écran" : "Plein écran"}
          </button>
          <div class="playback-stage">
            <PlaybackVideoView
              title="Les lumières de la ville"
              artwork={<div class="artwork" />}
              artist={<a href="#/artist/fiction">Camille Laurent</a>}
              expanded={expanded()}
            >
              <video width="960" height="540" controls />
            </PlaybackVideoView>
          </div>
        </div>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const metadata = canvasElement.querySelector<HTMLElement>(".playback-video-metadata")!;
    const video = canvasElement.querySelector("video");
    const initial = metadata.getBoundingClientRect().height;
    expect(initial).toBeGreaterThan(30);
    await userEvent.click(canvas.getByRole("button", { name: /^Plein écran$/ }));
    expect(metadata.inert).toBe(true);
    await waitFor(() => expect(metadata.getBoundingClientRect().height).toBeLessThan(1));
    expect(canvasElement.querySelector("video")).toBe(video);
    await userEvent.click(canvas.getByRole("button", { name: "Quitter le plein écran" }));
    await waitFor(() => expect(metadata.getBoundingClientRect().height).toBeCloseTo(initial, 0));
    expect(metadata.inert).toBe(false);
    expect(canvasElement.querySelector("video")).toBe(video);
    canvasElement.dataset.fullScreenMetadataChecked = "passed";
  },
};

export const VideoInHistory: Story = {
  render: () => (
    <ul class="personal-list">
      <HistoryExternalRow
        kind="video"
        name="Les lumières de la ville"
        artist="Camille Laurent"
        album="Concert de minuit"
        items={[]}
        at={1_795_123_456}
        duration={8_000}
      />
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole("listitem");
    expect(row.querySelector("svg.lucide-film")).toBeVisible();
    expect(canvas.getByText("Les lumières de la ville")).toBeVisible();
    expect(canvas.getByText("Camille Laurent")).toBeVisible();
    expect(canvas.getByText("Concert de minuit")).toBeVisible();
    expect(canvas.getByText(/8 s visionnées/)).toBeVisible();
    canvasElement.dataset.videoHistoryChecked = "passed";
  },
};

export const FooterSeek: Story = {
  render: () => {
    const clip = {};
    const [position, setPosition] = createSignal(2);
    return (
      <>
        <MediaSeekTimeline
          media={clip}
          position={position()}
          duration={30}
          step="any"
          disabled={false}
          onSeek={setPosition}
        />
        <button type="button" onClick={() => setPosition(3)}>
          Avancer l’horloge
        </button>
        <output>{position()}</output>
      </>
    );
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const range = canvas.getByRole("slider", { name: "Position de lecture" }) as HTMLInputElement;
    range.value = "17";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    canvas.getByRole("button", { name: "Avancer l’horloge" }).click();
    expect(canvasElement.querySelector("output")).toHaveTextContent("3");
    expect(range.valueAsNumber).toBe(17);
    range.dispatchEvent(new Event("change", { bubbles: true }));
    expect(canvasElement.querySelector("output")).toHaveTextContent("17");
    expect(range).toHaveAttribute("aria-valuetext", "0:17");
  },
};
