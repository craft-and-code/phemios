import { queueSearch } from "../../../src/library/personal-search";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, userEvent, within, fireEvent } from "storybook/test";
import { PlaylistsView } from "../../../src/components/PlaylistsView";
import { PlaybackQueueView } from "../../../src/components/PlaybackQueueView";
import { QueueTrackRow } from "../../../src/components/QueueTrackRow";
import { createQueueDrag } from "../../../src/components/queue-drag";
import { Icon } from "../../../src/components/Icon";
import { StickyHeader } from "../../../src/components/StickyHeader";
/** Fictional metadata replaces IO; both presentations observe one owner outside the switched view. */
function Demo(props: { count: number; connected?: boolean; query?: string }) {
  const [order, setOrder] = createSignal(Array.from({ length: props.count }, (_, index) => index)),
    [starts, setStarts] = createSignal(0);
  const drag = createQueueDrag({
    enabled: () => order().length > 1,
    id: () => 4,
    order,
    onReorder: setOrder,
  });
  const matched = () =>
    queueSearch(
      order().map((index) => ({
        index,
        title: `Track ${index + 1}`,
        artist: "Example Artist",
        album: null,
      })),
      props.query ?? "",
    ).map((row) => row.index);
  const rows = () => (
    <ol>
      <For each={matched()}>
        {(index) => (
          <QueueTrackRow
            position={order().indexOf(index) + 1}
            total={order().length}
            standalone
            row={{
              index,
              reference: `track:${index}`,
              title: `Track ${index + 1}`,
              artist: "Example Artist",
              album: null,
              number: index + 1,
              albumTotal: 30,
            }}
            cover={
              index % 2 === 0 ? (
                <div class="personal-artwork">
                  <div class="artwork real-art queue-catalogue-artwork">
                    <img
                      src={`data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#35595f"/><circle cx="20" cy="20" r="12" fill="#c9d7bb"/></svg>')}`}
                      alt=""
                      draggable={false}
                    />
                  </div>
                </div>
              ) : (
                <Icon name="disc" />
              )
            }
            reorderable={order().length > 1}
            playable
            drag={drag}
            onGrip={() => () => {}}
            onPlay={() => setStarts(starts() + 1)}
            removeDisabled={false}
            onRemove={() => setOrder(order().filter((row) => row !== index))}
            words={{ available: false, busy: false, disabled: true, onAction: () => {} }}
          />
        )}
      </For>
    </ol>
  );
  return (
    <div class="playlist-story">
      <PlaylistsView
        queue={(navigation) => (
          <section class="playback-page playlist-page">
            <PlaybackQueueView
              standalone
              headerVisible={props.connected}
              count={order().length}
              matchedCount={props.query?.trim() ? matched().length : undefined}
              duration={`${order().length}:00`}
              navigation={navigation}
              actions={
                <>
                  <button
                    class="icon-button"
                    aria-label="Ajouter une piste"
                    onClick={() => setOrder([...order(), Math.max(-1, ...order()) + 1])}
                  >
                    <Icon name="plus" />
                  </button>
                  <button
                    class="icon-button"
                    aria-label="Créer une collection"
                    disabled={!order().length}
                  >
                    <Icon name="library" />
                  </button>
                  <button
                    class="icon-button"
                    aria-label="Vider la liste"
                    disabled={!order().length}
                    onClick={() => setOrder([])}
                  >
                    <Icon name="trash" />
                  </button>
                </>
              }
            >
              {rows()}
            </PlaybackQueueView>
          </section>
        )}
        files={(navigation) => (
          <section class="page m3u-page">
            <StickyHeader>
              <div class="m3u-toolbar">
                {navigation}
                <span>Fichiers M3U</span>
              </div>
            </StickyHeader>
            <p>Existing list.m3u</p>
          </section>
        )}
      />
      <output aria-label="Starts">{starts()}</output>
    </div>
  );
}
const meta = { title: "Media/Playlists", component: Demo, args: { count: 0 } } satisfies Meta<
  typeof Demo
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const EmptyAndBuild: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText("La liste de lecture est vide.")).toBeVisible();
    expect(canvas.queryByRole("button", { name: "Fermer" })).toBeNull();
    expect(canvas.getByRole("button", { name: "Créer une collection" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter une piste" }));
    expect(canvas.getByText("Track 1", { exact: true })).toBeVisible();
    expect(canvas.getByRole("button", { name: "Créer une collection" })).toBeEnabled();
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    const files = canvas.getByRole("button", { name: "Parcourir les fichiers M3U" });
    expect(files).toHaveTextContent("Parcourir les fichiers M3U");
    expect(files.querySelector("svg path")?.getAttribute("d")).toBe("M5 12h14m-7-7 7 7-7 7");
    expect(files.classList.contains("metadata-link")).toBe(true);
    await userEvent.click(files);
    expect(canvas.getByText("Existing list.m3u")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Revenir à la liste de lecture" }));
    expect(canvas.getByText("Track 1", { exact: true })).toBeVisible();
    expect(canvas.getByText("1 pistes · 1:00")).toBeVisible();
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    await userEvent.click(canvas.getByRole("button", { name: "Vider la liste" }));
    expect(canvas.getByText("La liste de lecture est vide.")).toBeVisible();
  },
};
export const Scrollable: Story = {
  args: { count: 30 },
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector<HTMLElement>(".standalone-queue")!,
      list = root.querySelector("ol")!,
      header = root.querySelector("header")!,
      top = header.getBoundingClientRect().top;
    expect(getComputedStyle(root).position).toBe("static");
    expect(root.getBoundingClientRect().width).toBeGreaterThan(300);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    list.scrollTop = list.scrollHeight;
    expect(header.getBoundingClientRect().top).toBe(top);
    expect(root.scrollTop).toBe(0);
  },
};

export const CoverPlacement: Story = {
  args: { count: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      rows = canvasElement.querySelectorAll("li[data-queue-index]");
    for (const row of rows) {
      const cover = row.querySelector(".queue-track-cover"),
        remove = row.querySelector(".queue-remove")!,
        title = row.querySelector(".queue-track")!;
      expect(cover).not.toBeNull();
      const box = cover!.getBoundingClientRect();
      expect(box.width).toBe(40);
      expect(box.height).toBe(40);
      expect(remove.getBoundingClientRect().right).toBeLessThanOrEqual(box.left);
      expect(box.right).toBeLessThanOrEqual(title.getBoundingClientRect().left);
    }
    const image = rows[0]!.querySelector(".queue-track-cover img")!.getBoundingClientRect();
    expect(image.width).toBe(38);
    expect(image.height).toBe(38);
    expect(rows[1]!.querySelector(".queue-track-cover svg")).not.toBeNull();
    fireEvent.dragStart(rows[0]!, { dataTransfer: new DataTransfer() });
    const preview = document.querySelector(".queue-drag-preview .queue-track-cover")!;
    expect(preview.getBoundingClientRect().width).toBe(40);
    expect(preview.getBoundingClientRect().height).toBe(40);
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".queue-drag-preview")).toBeNull();
    await userEvent.click(rows[0]!.querySelector(".queue-remove")!);
    expect(canvas.queryByText("Track 1", { exact: true })).toBeNull();
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
  },
};

export const Disconnected: Story = {
  args: { count: 0, connected: false },
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector(".standalone-queue > header")!;
    expect(header.getBoundingClientRect().height).toBe(0);
    expect(
      within(canvasElement).queryByRole("button", { name: "Ajouter une piste" }),
    ).not.toBeInTheDocument();
    expect(within(canvasElement).getByText("La liste de lecture est vide.")).toBeVisible();
  },
};
export const DisconnectedDrawer: Story = {
  render: () => (
    <section class="playback-page" style={{ height: "400px" }}>
      <PlaybackQueueView
        count={0}
        headerVisible={false}
        actions={<button>Queue action</button>}
        onClose={() => {}}
        search={<button>Queue search</button>}
      >
        <ol />
      </PlaybackQueueView>
    </section>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: "Queue action" })).toBeVisible();
    expect(canvas.getByRole("button", { name: "Queue search" })).toBeVisible();
    expect(canvas.getByRole("button", { name: "Fermer" })).toBeVisible();
  },
};

export const SearchDoesNotClearQueue: Story = {
  args: { count: 3, query: "absent" },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText("Aucun résultat dans cette sélection.")).toBeVisible();
    expect(canvas.getByText("0 / 3 pistes · 3:00")).toBeVisible();
    expect(canvas.getByRole("button", { name: "Vider la liste" })).toBeEnabled();
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
  },
};

export const FilteredPositions: Story = {
  args: { count: 3, query: "Track 2" },
  play: ({ canvasElement }) => {
    const numbers = Array.from(canvasElement.querySelectorAll(".queue-track-number"), (row) =>
      row.textContent?.trim(),
    );
    expect(numbers).toEqual(["2/3"]);
    canvasElement.dataset.queueNumberingChecked = "passed";
  },
};

export const CompactQueue: Story = {
  args: { count: 3 },
  decorators: [
    (Story) => (
      <div style={{ width: "160px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const row = canvasElement.querySelector<HTMLElement>("[data-queue-index='0']")!;
    const count = canvasElement.querySelector(".queue-workspace-header .result-count")!;
    const browse = c.getByRole("button", { name: "Parcourir les fichiers M3U" });
    expect(browse.getBoundingClientRect().top).toBeGreaterThan(
      count.getBoundingClientRect().bottom,
    );
    const rect = row.getBoundingClientRect();
    const title = row.querySelector("strong")!.getBoundingClientRect();
    expect(title.width).toBeGreaterThan(40);
    expect(title.right).toBeLessThanOrEqual(rect.right + 1);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    await userEvent.click(within(row).getByRole("button", { name: /^Track 1/ }));
    expect(c.getByLabelText("Starts")).toHaveTextContent("1");
    canvasElement.dataset.queueCompactChecked = "passed";
  },
};
