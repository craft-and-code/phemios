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
        bytes: 80_000_000,
        duration_ms: 269_960,
      },
      {
        id: "0000000000000002",
        selection_key: "0000000000000002",
        name: "03 Retour sous la pluie.m4v",
        bytes: 90_000_000,
        duration_ms: 356_000,
      },
      {
        id: "0000000000000003",
        selection_key: "0000000000000003",
        name: "04 Un titre plus long, enregistré en public.m4v",
        bytes: 95_000_000,
        duration_ms: 343_880,
      },
    ],
    audioCount: 1,
    excluded: [],
    onToggle: fn(),
    onSelect: fn(),
    onAppend: fn(async () => 1),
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
    expect(canvas.getByLabelText("Poids total des vidéos")).toBeVisible();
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
    for (const row of rows) {
      const symbol = within(row).getByRole("img", { name: "Vidéo" }).getBoundingClientRect();
      const add = within(row)
        .getByRole("button", { name: /^Ajouter / })
        .getBoundingClientRect();
      const play = within(row)
        .getByRole("button", { name: /^Lire / })
        .getBoundingClientRect();
      expect(symbol.right).toBeLessThanOrEqual(add.left);
      expect(add.right).toBeLessThanOrEqual(play.left);
      expect(Math.abs(add.top + add.height / 2 - play.top - play.height / 2)).toBeLessThan(1);
      expect(add.width).toBe(30);
      expect(add.height).toBe(30);
    }
    expect(canvas.getAllByRole("button", { name: /^Lire / })).toHaveLength(3);
    const play = canvas.getAllByRole("button", { name: /^Lire / })[0]!;
    const resting = getComputedStyle(play).backgroundColor;
    canvas.getByRole("button", { name: "Les lumières de la ville" }).focus();
    await userEvent.tab();
    const add = canvas.getAllByRole("button", { name: /^Ajouter .* à la suite$/ })[0]!;
    expect(add).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(args.onAppend).toHaveBeenCalledWith(0);
    expect(args.onSelect).not.toHaveBeenCalled();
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

export const Exclusions: Story = {
  render: (args) => {
    const [excluded, setExcluded] = createSignal<string[]>([]);
    return (
      <div class="album-page">
        <AlbumVideosView
          {...args}
          excluded={excluded()}
          onToggle={(index) => {
            const id = args.items[index]!.selection_key!;
            setExcluded((old) =>
              old.includes(id) ? old.filter((key) => key !== id) : [...old, id],
            );
          }}
        />
      </div>
    );
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const fullDuration = canvas.getByLabelText("Durée totale");
    const fullSize = canvas.getByLabelText("Poids total des vidéos");
    const duration = canvas.getByLabelText("Durée des vidéos incluses");
    const size = canvas.getByLabelText("Poids des vidéos incluses");
    expect(fullDuration).toHaveTextContent("16:09");
    expect(fullSize).toHaveTextContent("265 Mo");
    expect(duration).not.toBeVisible();
    const heading = canvas.getByRole("heading", { name: "Vidéos" });
    const rows = canvas.getAllByRole("listitem");
    const top = rows[0]!.getBoundingClientRect().top;
    const headingTop = heading.getBoundingClientRect().top;
    const actionsTop = rows[0]!.querySelector(".track-actions")!.getBoundingClientRect().top;
    const boxes = canvas.getAllByRole("checkbox");
    await userEvent.click(boxes[0]!);
    expect(duration).toBeVisible();
    expect(duration).toHaveTextContent("11:39");
    expect(size).toHaveTextContent("185 Mo");
    expect(rows[0]).toHaveClass("track-row-album-hidden");
    const add = within(rows[0]!).getByRole("button", { name: /^Ajouter / });
    await userEvent.click(add);
    expect(args.onAppend).toHaveBeenCalledWith(0);
    expect(args.onSelect).not.toHaveBeenCalled();
    for (const box of boxes.slice(1)) await userEvent.click(box);
    expect(duration).toHaveTextContent("0:00");
    expect(size).toHaveTextContent("0 o");
    expect(fullDuration).toHaveTextContent("16:09");
    expect(fullSize).toHaveTextContent("265 Mo");
    await userEvent.click(boxes[0]!);
    expect(duration).toHaveTextContent("4:29");
    expect(size).toHaveTextContent("80,0 Mo");
    expect(Math.abs(heading.getBoundingClientRect().top - headingTop)).toBeLessThan(1);
    expect(Math.abs(rows[0]!.getBoundingClientRect().top - top)).toBeLessThan(1);
    expect(
      Math.abs(rows[0]!.querySelector(".track-actions")!.getBoundingClientRect().top - actionsTop),
    ).toBeLessThan(1);
    expect(
      top - canvasElement.querySelector(".section-heading")!.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(4);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.videoExclusionsChecked = "passed";
  },
};

export const UnknownDuration: Story = {
  ...Exclusions,
  args: {
    items: [
      {
        id: "0000000000000001",
        selection_key: "0000000000000001",
        name: "01 Un clip.mp4",
        bytes: 800,
        duration_ms: null,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByLabelText("Durée totale")).toHaveTextContent("Inconnue");
    await userEvent.click(canvas.getByRole("checkbox"));
    expect(canvas.getByLabelText("Durée des vidéos incluses")).toHaveTextContent("0:00");
    expect(canvas.getByLabelText("Poids des vidéos incluses")).toHaveTextContent("0 o");
    expect(canvas.getByLabelText("Durée totale")).toHaveTextContent("Inconnue");
    canvasElement.dataset.unknownVideoDurationChecked = "passed";
  },
};

export const UnavailableAppend: Story = {
  args: { appendReason: "Votre compte ne permet pas la lecture." },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const add of canvas.getAllByRole("button", { name: /^Ajouter / })) {
      expect(add).toBeDisabled();
      expect(add).toHaveAttribute("title", "Votre compte ne permet pas la lecture.");
    }
    canvasElement.dataset.videoAppendUnavailableChecked = "passed";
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
