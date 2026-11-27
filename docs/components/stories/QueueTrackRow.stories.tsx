import { createMediaLevel } from "../../../src/library/media-level";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For, onMount, onCleanup, Show } from "solid-js";
import { expect, userEvent, within, fireEvent, waitFor } from "storybook/test";
import { QueueTrackRow } from "../../../src/components/QueueTrackRow";
import { createQueueDrag } from "../../../src/components/queue-drag";
const lyricsVersions = [
  { id: 10, album: "Édition originale", duration_secs: 120, first_cue_ms: 15000 },
  {
    id: 20,
    album: "Réédition avec un nom particulièrement long",
    duration_secs: 121,
    first_cue_ms: 18500,
  },
];
function Demo(props: {
  count: number;
  covers?: boolean;
  download?: boolean;
  numberingMax?: number;
  lyricsChoice?: boolean;
  videoRow?: boolean;
}) {
  const [rows, setRows] = createSignal(
      Array.from({ length: props.count }, (_, index) => ({
        index,
        reference: `track:${index}`,
        title: ["Northern Lights", "Another Morning", "Last Train"][index]!,
        artist: "Example Artist",
        album: null,
        number: index + 1,
        albumTotal: 3,
        durationMs: index === 0 ? 185000 : null,
        ...(props.videoRow && index === 1
          ? {
              video: {
                item: {
                  id: "0000000000000001",
                  name: "Another Morning.mp4",
                  bytes: 800,
                  duration_ms: 120000,
                },
                stream: true,
                compact: true,
              },
            }
          : {}),
      })),
    ),
    [starts, setStarts] = createSignal(0),
    [lyricsChoice, setLyricsChoice] = createSignal<number>(),
    [downloads, setDownloads] = createSignal(0),
    [downloading, setDownloading] = createSignal(false),
    [artworkMounts, setArtworkMounts] = createSignal(0),
    [liveArtwork, setLiveArtwork] = createSignal(0),
    [alternateArtwork, setAlternateArtwork] = createSignal(false);
  function RowArtwork(props: { variant: string }) {
    onMount(() => {
      setArtworkMounts((count) => count + 1);
      setLiveArtwork((count) => count + 1);
    });
    onCleanup(() => setLiveArtwork((count) => count - 1));
    return <span>{props.variant}</span>;
  }
  const enabled = () => rows().length > 1;
  const drag = createQueueDrag({
    enabled,
    id: () => 17,
    order: () => rows().map((row) => row.index),
    onReorder: (order) => setRows(order.map((index) => rows().find((row) => row.index === index)!)),
  });
  return (
    <section class="playback-page" classList={{ "playlist-page": !!props.numberingMax }}>
      <aside
        class="playback-queue"
        classList={{ "standalone-queue": !!props.numberingMax }}
        style={{ width: "460px", "max-width": "100%" }}
      >
        <h2>Liste de lecture</h2>
        <ol>
          <For each={rows()}>
            {(row, index) => (
              <QueueTrackRow
                row={row}
                position={(props.numberingMax ?? rows().length) - rows().length + index() + 1}
                total={props.numberingMax ?? rows().length}
                standalone={!!props.numberingMax}
                cover={
                  props.covers ? (
                    alternateArtwork() ? (
                      <RowArtwork variant="Updated cover" />
                    ) : (
                      <RowArtwork variant="Cover" />
                    )
                  ) : undefined
                }
                status={row.index === 0 ? "playing" : undefined}
                level={0.7}
                reorderable={enabled()}
                playable
                drag={drag}
                onGrip={() => () => {}}
                onPlay={() => setStarts(starts() + 1)}
                words={{
                  get available() {
                    return !props.download && !props.lyricsChoice;
                  },
                  get busy() {
                    return downloading();
                  },
                  disabled: !props.download && !props.lyricsChoice,
                  versions: props.lyricsChoice ? lyricsVersions : undefined,
                  onChoose: setLyricsChoice,
                  onAction: () => {
                    setDownloads((value) => value + 1);
                    setDownloading(true);
                  },
                }}
                removeDisabled={false}
                onRemove={() => setRows(rows().filter((item) => item.index !== row.index))}
              />
            )}
          </For>
        </ol>
        <output aria-label="Starts">{starts()}</output>
        <Show when={props.lyricsChoice}>
          <output aria-label="Version retenue">{lyricsChoice() ?? "Aucune"}</output>
        </Show>
        <output aria-label="Downloads">{downloads()}</output>
        <output aria-label="Artwork mounts">{artworkMounts()}</output>
        <Show when={props.covers}>
          <output aria-label="Active artwork">{liveArtwork()}</output>
          <button onClick={() => setAlternateArtwork(!alternateArtwork())}>Replace artwork</button>
        </Show>
      </aside>
    </section>
  );
}
const meta = { title: "Media/QueueTrackRow", component: Demo, args: { count: 3 } } satisfies Meta<
  typeof Demo
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PlacementAndRemoval: Story = {
  play: async ({ canvasElement }) => {
    expect(canvasElement.querySelector(".queue-track-cover")).toBeNull();
    expect(canvasElement.querySelector(".queue-track-description small")?.textContent).toBe(
      "Example Artist",
    );
    const activity = within(canvasElement).getByRole("img", {
      name: "Niveau audio de la piste en lecture",
    });
    expect(activity.children).toHaveLength(4);
    expect(canvasElement.querySelector(".queue-track-state svg")).toBeNull();
    expect(
      new Set(Array.from(activity.children).map((bar) => bar.getBoundingClientRect().left)).size,
    ).toBe(4);
    await userEvent.click(activity);
    expect(within(canvasElement).getByLabelText("Starts")).toHaveTextContent("0");
    const canvas = within(canvasElement),
      remove = canvas.getByRole("button", {
        name: "Retirer Northern Lights de la liste de lecture",
      }),
      title = canvas.getByText("Northern Lights", { exact: true });
    expect(remove.getBoundingClientRect().right).toBeLessThanOrEqual(
      title.getBoundingClientRect().left,
    );
    const center = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    expect(center(remove) - center(title)).toBeCloseTo(3, 0);
    expect(getComputedStyle(remove).color).toBe("rgb(212, 119, 119)");
    await userEvent.click(remove);
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Another Morning de la liste de lecture" }),
    );
    expect(canvas.getByRole("button", { name: "Déplacer Last Train" })).toBeDisabled();
    expect(canvasElement.querySelector("li")?.draggable).toBe(false);
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
  },
};
export const ReorderAndPreview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      first = canvasElement.querySelector<HTMLLIElement>("li[data-queue-index='0']")!,
      last = canvasElement.querySelector<HTMLLIElement>("li[data-queue-index='2']")!,
      box = first.getBoundingClientRect();
    fireEvent.dragStart(first, {
      dataTransfer: new DataTransfer(),
      clientX: box.left + 80,
      clientY: box.top + 15,
    });
    const preview = document.querySelector<HTMLElement>(".queue-drag-preview")!;
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(preview).toHaveAttribute("inert");
    expect(getComputedStyle(preview).pointerEvents).toBe("none");
    expect(preview.getBoundingClientRect().width).toBeCloseTo(box.width, 0);
    expect(getComputedStyle(preview.querySelector("li")!).boxShadow).not.toBe("none");
    fireEvent.dragOver(last);
    expect(last).toHaveClass("queue-drop-target");
    fireEvent.drop(last);
    expect(document.querySelector(".queue-drag-preview")).toBeNull();
    expect(
      [...canvasElement.querySelectorAll("li[data-queue-index]")].map((row) =>
        row.getAttribute("data-queue-index"),
      ),
    ).toEqual(["1", "2", "0"]);
    expect(
      Array.from(canvasElement.querySelectorAll(".queue-track-number"), (row) =>
        row.textContent?.trim(),
      ),
    ).toEqual(["1/3", "2/3", "3/3"]);
    const grip = canvas.getByRole("button", { name: "Déplacer Northern Lights" });
    grip.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(
      [...canvasElement.querySelectorAll("li[data-queue-index]")].map((row) =>
        row.getAttribute("data-queue-index"),
      ),
    ).toEqual(["1", "0", "2"]);
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    const numbers = () =>
      Array.from(canvasElement.querySelectorAll(".queue-track-number"), (row) =>
        row.textContent?.trim(),
      );
    expect(numbers()).toEqual(["1/3", "2/3", "3/3"]);
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Northern Lights de la liste de lecture" }),
    );
    expect(numbers()).toEqual(["1/2", "2/2"]);
    canvasElement.dataset.queueNumberingChecked = "passed";
  },
};
export const Single: Story = { args: { count: 1 } };
export const Interactive: Story = {};

export const CancelledDrag: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      first = canvasElement.querySelector<HTMLLIElement>("li[data-queue-index='0']")!;
    fireEvent.dragStart(first, { dataTransfer: new DataTransfer() });
    expect(document.querySelectorAll(".queue-drag-preview")).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".queue-drag-preview")).toBeNull();
    fireEvent.drop(canvasElement.querySelector("li[data-queue-index='2']")!);
    expect(
      [...canvasElement.querySelectorAll("li[data-queue-index]")].map((row) =>
        row.getAttribute("data-queue-index"),
      ),
    ).toEqual(["0", "1", "2"]);
    fireEvent.dragStart(first, { dataTransfer: new DataTransfer() });
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Another Morning de la liste de lecture" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Last Train de la liste de lecture" }),
    );
    expect(document.querySelector(".queue-drag-preview")).toBeNull();
    expect(canvas.getByRole("button", { name: "Déplacer Northern Lights" })).toBeDisabled();
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
  },
};

export const NumbersAreInert: Story = {
  args: { count: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      numbers = canvasElement.querySelectorAll(".queue-track-number");
    await userEvent.click(numbers[0]!);
    await userEvent.click(numbers[1]!);
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    const remove = canvas.getByRole("button", {
      name: "Retirer Northern Lights de la liste de lecture",
    });
    const center = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    expect(center(remove) - center(numbers[0]!)).toBeCloseTo(0, 0);
    expect(getComputedStyle(numbers[0]!).cursor).toBe("default");
    await userEvent.click(canvas.getByRole("button", { name: /^Northern Lights Example Artist/ }));
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("1");
  },
};
export const TwoTrackDropDirections: Story = {
  args: { count: 2 },
  play: async ({ canvasElement }) => {
    const first = canvasElement.querySelector<HTMLLIElement>("li[data-queue-index='0']")!,
      second = canvasElement.querySelector<HTMLLIElement>("li[data-queue-index='1']")!;
    const order = () =>
      [...canvasElement.querySelectorAll("li[data-queue-index]")].map((row) =>
        row.getAttribute("data-queue-index"),
      );
    fireEvent.dragStart(first, { dataTransfer: new DataTransfer() });
    fireEvent.dragOver(first);
    expect(getComputedStyle(first).boxShadow).toBe("none");
    fireEvent.dragOver(second);
    expect(getComputedStyle(second).boxShadow).toContain("0px -2px");
    fireEvent.drop(second);
    expect(order()).toEqual(["1", "0"]);
    fireEvent.dragStart(first, { dataTransfer: new DataTransfer() });
    fireEvent.dragOver(second);
    expect(getComputedStyle(second).boxShadow).toContain("0px 2px");
    fireEvent.drop(second);
    expect(order()).toEqual(["0", "1"]);
  },
};

export const StableArtwork: Story = {
  args: { count: 2, covers: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvasElement.querySelectorAll(".queue-track-cover")).toHaveLength(2);
    expect(canvas.getByLabelText("Artwork mounts")).toHaveTextContent("2");
    await userEvent.click(canvas.getByRole("button", { name: /^Northern Lights Example Artist/ }));
    expect(canvas.getByLabelText("Artwork mounts")).toHaveTextContent("2");
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("1");
    await userEvent.click(canvas.getByRole("button", { name: "Replace artwork" }));
    expect(canvas.getByLabelText("Artwork mounts")).toHaveTextContent("4");
    expect(canvas.getByLabelText("Active artwork")).toHaveTextContent("2");
    expect(canvas.getAllByText("Updated cover", { exact: true })).toHaveLength(2);
    await userEvent.click(
      canvas.getByRole("button", { name: "Retirer Northern Lights de la liste de lecture" }),
    );
    expect(canvas.getByLabelText("Active artwork")).toHaveTextContent("1");
  },
};

export const DownloadDoesNotPlay: Story = {
  args: { count: 1, download: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Télécharger les paroles" });
    await userEvent.click(button.querySelector("path")!);
    expect(canvas.getByLabelText("Downloads")).toHaveTextContent("1");
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    expect(
      canvas.getByRole("button", { name: "Arrêter le téléchargement des paroles" }),
    ).toBeEnabled();
  },
};

export const ChooseLyrics: Story = {
  args: { count: 1, lyricsChoice: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const launch = canvas.getByRole("button", { name: "Choisir la version des paroles" });
    const result = canvas.getByLabelText("Version retenue");
    const track = canvas.getByText("Northern Lights", { exact: true });
    const row = track.closest("li")!;
    const before = row.getBoundingClientRect().height;
    await userEvent.click(launch);
    const dialog = within(document.body).getByRole("dialog", {
      name: "Choisir la version des paroles",
    });
    const select = within(dialog).getByRole("combobox");
    expect(select).toHaveFocus();
    expect(dialog.getBoundingClientRect().right).toBeLessThan(window.innerWidth);
    await userEvent.click(within(dialog).getByText("Version LRCLIB"));
    await userEvent.click(select);
    await userEvent.click(within(dialog).getByRole("option", { name: /Version 2/ }));
    expect(result).toHaveTextContent("Aucune");
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(launch).toHaveFocus();
    await userEvent.click(launch);
    const reopened = within(document.body).getByRole("dialog");
    await userEvent.click(within(reopened).getByRole("combobox"));
    await userEvent.click(within(reopened).getByRole("option", { name: /Version 2/ }));
    await userEvent.click(
      within(reopened).getByRole("button", { name: "Télécharger cette version" }),
    );
    expect(result).toHaveTextContent("20");
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    expect(row.getBoundingClientRect().height).toBe(before);
    result.dataset.lyricsVersionChecked = "passed";
  },
};

export const LongTrackNumbers: Story = {
  args: { covers: true, numberingMax: 9999 },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const number = within(canvasElement).getByText("9999/9999");
    const row = number.closest("li")!;
    const remove = row.querySelector(".queue-remove")!.getBoundingClientRect();
    const cover = row.querySelector(".queue-track-cover")!.getBoundingClientRect();
    const title = row.querySelector(".queue-track-description")!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(number);
    const glyphs = range.getBoundingClientRect();
    const box = number.getBoundingClientRect();
    expect(glyphs.left).toBeGreaterThanOrEqual(box.left - 0.5);
    expect(glyphs.right).toBeLessThanOrEqual(box.right + 0.5);
    expect(Math.abs(glyphs.top - box.top)).toBeLessThan(10);
    expect(box.right).toBeLessThanOrEqual(remove.left + 0.5);
    expect(title.left).toBeGreaterThanOrEqual(cover.right);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    const canvas = within(canvasElement);
    const activeRemove = canvas.getByRole("button", {
      name: "Retirer Northern Lights de la liste de lecture",
    });
    const activity = canvas.getByRole("img", { name: "Niveau audio de la piste en lecture" });
    const cross = activeRemove.getBoundingClientRect();
    const bars = activity.getBoundingClientRect();
    expect(bars.left + bars.width / 2).toBeCloseTo(cross.left + cross.width / 2, 0);
    expect(bars.top).toBeGreaterThanOrEqual(cross.bottom);
    await userEvent.click(activity);
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    canvasElement.dataset.queueLongNumberChecked = "passed";
  },
};

export const LongTrackNumbersNarrow: Story = {
  ...LongTrackNumbers,
  decorators: [
    (Story) => (
      <div style={{ width: "236px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const VideoAlignment: Story = {
  args: { count: 2, numberingMax: 2, videoRow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lyrics = canvas.getByRole("img", { name: /^Synchronisation à vérifier$/ });
    const video = canvas.getByRole("img", { name: /^Vidéo$/ });
    const words = lyrics.querySelector("svg")!.getBoundingClientRect();
    const clip = video.querySelector("svg")!.getBoundingClientRect();
    expect(Math.abs(clip.left - words.left)).toBeLessThan(0.5);
    expect(clip.width).toBe(words.width);
    expect(clip.height).toBe(words.height);
    expect(clip.width).toBe(20);
    for (const marker of [lyrics, video]) {
      const slot = marker.getBoundingClientRect();
      const glyph = marker.querySelector("svg")!.getBoundingClientRect();
      expect(Math.abs(glyph.top + glyph.height / 2 - slot.top - slot.height / 2)).toBeLessThan(0.5);
      expect(glyph.left).toBeGreaterThanOrEqual(slot.left);
      expect(glyph.right).toBeLessThanOrEqual(slot.right);
    }
    canvasElement.dataset.queueVideoAlignmentChecked = "passed";
  },
};

export const RadioPlaying: Story = {
  render: () => {
    const [playing, setPlaying] = createSignal(true),
      [amplitude, setAmplitude] = createSignal(0.15);
    const level = createMediaLevel(
      () => (playing() ? "radio:fictional" : undefined),
      (samples) => {
        samples.fill(amplitude());
        return true;
      },
    );
    const drag = createQueueDrag({
      enabled: () => false,
      order: () => [0],
      id: () => 1,
      onReorder: () => {},
    });
    return (
      <section class="playback-page">
        <aside class="playback-queue" style={{ width: "460px", "max-width": "100%" }}>
          <ol>
            <QueueTrackRow
              row={{
                index: 0,
                reference: "radio:@phemios/local/fictional",
                title: "Radio Horizons",
                artist: "Radio en direct",
                album: null,
                number: 1,
                albumTotal: 1,
                radio: {
                  uuid: "fictional",
                  name: "Radio Horizons",
                  country: "France",
                  tags: "jazz",
                  codec: "FLAC",
                  bitrate: 800,
                },
              }}
              position={1}
              total={1}
              status={playing() ? "playing" : "paused"}
              level={level()}
              reorderable={false}
              playable
              drag={drag}
              onGrip={() => () => {}}
              onPlay={() => {}}
              removeDisabled={false}
              onRemove={() => {}}
              words={{ available: false, busy: false, disabled: true, onAction: () => {} }}
            />
          </ol>
          <button onClick={() => setAmplitude(0.85)}>Signal plus fort</button>
          <button onClick={() => setPlaying(false)}>Pause</button>
        </aside>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      bars = canvasElement.querySelectorAll<HTMLElement>(".playing-bars > span");
    expect(bars).toHaveLength(4);
    await waitFor(() => expect(bars[1]!.getBoundingClientRect().height).toBeGreaterThan(3));
    const before = bars[1]!.getBoundingClientRect().height;
    await userEvent.click(c.getByRole("button", { name: "Signal plus fort" }));
    await waitFor(() =>
      expect(bars[1]!.getBoundingClientRect().height).toBeGreaterThan(before + 2),
    );
    await userEvent.click(c.getByRole("button", { name: /^Pause$/ }));
    await waitFor(() =>
      expect([...bars].every((bar) => Math.abs(bar.getBoundingClientRect().height - 2) < 0.1)).toBe(
        true,
      ),
    );
    canvasElement.dataset.radioBarsChecked = "passed";
  },
};

export const Durations: Story = {
  args: { count: 2, numberingMax: 9 },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      title = c.getByText("Northern Lights").getBoundingClientRect(),
      duration = c.getByText("3:05").getBoundingClientRect();
    expect(duration.left).toBeGreaterThan(title.right);
    expect(Math.abs(duration.top + duration.height - title.top - title.height)).toBeLessThan(5);
    expect(c.queryByText("0:00")).toBeNull();
  },
};
