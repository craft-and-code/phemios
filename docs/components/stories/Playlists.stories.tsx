import { queueSearch } from "../../../src/library/personal-search";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, userEvent, within, fireEvent } from "storybook/test";
import { PlaylistsView } from "../../../src/components/PlaylistsView";
import { PlaybackQueueView } from "../../../src/components/PlaybackQueueView";
import { createQueueTitleFilter, QueueTitleFilter } from "../../../src/components/QueueTitleFilter";
import { QueueClearButton } from "../../../src/components/QueueClearButton";
import { QueueTrackRow } from "../../../src/components/QueueTrackRow";
import { createQueueDrag } from "../../../src/components/queue-drag";
import { Icon } from "../../../src/components/Icon";
import { StickyHeader } from "../../../src/components/StickyHeader";
/** Fictional metadata replaces IO; both presentations observe one owner outside the switched view. */
function Demo(props: { count: number; connected?: boolean; query?: string }) {
  const [order, setOrder] = createSignal(Array.from({ length: props.count }, (_, index) => index)),
    [starts, setStarts] = createSignal(0);
  const titleFilter = createQueueTitleFilter(() => order().length);
  const filtered = () => !!(props.query?.trim() || titleFilter.value().trim());
  const reorderable = () => !filtered() && order().length > 1;
  const drag = createQueueDrag({
    enabled: reorderable,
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
      titleFilter.value(),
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
            reorderable={reorderable()}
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
              matchedCount={filtered() ? matched().length : undefined}
              duration={`${order().length}:00`}
              navigation={navigation}
              titleFilter={<QueueTitleFilter filter={titleFilter} />}
              endActions={
                <>
                  <div class="selection-collection">
                    <button
                      class="icon-button"
                      aria-label="Créer une collection"
                      disabled={!order().length}
                    >
                      <Icon name="library" />
                    </button>
                  </div>
                  <QueueClearButton
                    standalone
                    count={order().length}
                    busy={false}
                    clearing={false}
                    onClear={() => setOrder([])}
                  />
                </>
              }
              actions={
                <>
                  <button
                    class="icon-button"
                    aria-label="Ajouter une piste"
                    onClick={() => setOrder([...order(), Math.max(-1, ...order()) + 1])}
                  >
                    <Icon name="plus" />
                  </button>
                  <For each={["ordered", "alphabet", "reverse", "lyrics-download"] as const}>
                    {(icon) => (
                      <button type="button" class="icon-button" aria-label={icon} disabled>
                        <Icon name={icon} />
                      </button>
                    )}
                  </For>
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
    await userEvent.click(canvas.getByRole("button", { name: "Vider la liste de lecture" }));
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
    expect(canvas.getByRole("button", { name: "Vider la liste de lecture" })).toBeEnabled();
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

export const FilterTitles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const filter = canvas.getByRole("searchbox", { name: "Filtrer les titres" });
    const add = canvas.getByRole("button", { name: "Ajouter une piste" });
    for (let count = 0; count < 3; count++) {
      expect(filter).toBeDisabled();
      await userEvent.click(add);
    }
    expect(filter).toBeEnabled();
    const field = filter.getBoundingClientRect();
    const collection = canvas
      .getByRole("button", { name: "Créer une collection" })
      .getBoundingClientRect();
    const lyrics = canvas.getByRole("button", { name: "lyrics-download" }).getBoundingClientRect();
    const toolbar = canvasElement.querySelector(".queue-workspace-header")!.getBoundingClientRect();
    const clearQueue = canvas.getByRole("button", { name: "Vider la liste de lecture" });
    expect(add.getBoundingClientRect().left).toBeCloseTo(toolbar.left, 0);
    expect(field.left).toBeGreaterThanOrEqual(lyrics.right);
    expect(Math.abs(field.top + field.height / 2 - lyrics.top - lyrics.height / 2)).toBeLessThan(1);
    const clearQueueRect = clearQueue.getBoundingClientRect();
    expect(clearQueueRect.right).toBeCloseTo(toolbar.right, 0);
    expect(collection.left).toBeGreaterThan(field.right);
    expect(clearQueueRect.left - collection.right).toBeCloseTo(
      parseFloat(getComputedStyle(clearQueue.parentElement!).columnGap),
      0,
    );
    expect(collection.top + collection.height / 2).toBeCloseTo(
      clearQueueRect.top + clearQueueRect.height / 2,
      0,
    );
    expect(canvas.queryByRole("button", { name: "Effacer la recherche" })).toBeNull();

    await userEvent.type(filter, "Example Artist");
    expect(canvas.getByText("Aucun résultat dans cette sélection.")).toBeVisible();
    const clear = canvas.getByRole("button", { name: "Effacer la recherche" });
    const clearRect = clear.getBoundingClientRect();
    expect(field.right - clearRect.right).toBeCloseTo(6, 0);
    expect(clearRect.top + clearRect.height / 2).toBeCloseTo(field.top + field.height / 2, 0);
    await userEvent.click(clear);
    expect(filter).toHaveValue("");
    expect(filter).toHaveFocus();
    expect(canvas.getByText("Track 1", { exact: true })).toBeVisible();
    expect(canvas.queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
    await userEvent.type(filter, "tRACK 2");
    expect(canvas.getByText("1 / 3 pistes · 3:00")).toBeVisible();
    expect(canvas.getByText("2/3")).toBeVisible();
    expect(canvas.getByText("Track 2", { exact: true })).toBeVisible();
    expect(canvas.queryByText("Track 1", { exact: true })).toBeNull();
    expect(canvas.queryByText("Track 3", { exact: true })).toBeNull();
    expect(canvasElement.querySelector("[data-queue-index='1'] .queue-grip")).toBeDisabled();
    await userEvent.click(canvasElement.querySelector("[data-queue-index='1'] .queue-remove")!);
    expect(filter).toBeDisabled();
    expect(filter).toHaveValue("");
    expect(canvas.getByText("Track 1", { exact: true })).toBeVisible();
    expect(canvas.getByText("Track 3", { exact: true })).toBeVisible();
    expect(canvas.getByLabelText("Starts")).toHaveTextContent("0");
    canvasElement.dataset.queueTitleFilterChecked = "passed";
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
    const filter = c.getByRole("searchbox", { name: "Filtrer les titres" }).getBoundingClientRect();
    const toolbar = canvasElement.querySelector(".queue-actions")!.getBoundingClientRect();
    expect(filter.left).toBeGreaterThanOrEqual(toolbar.left);
    expect(filter.right).toBeLessThanOrEqual(toolbar.right + 1);
    const header = canvasElement.querySelector(".queue-workspace-header")!.getBoundingClientRect();
    const collection = c
      .getByRole("button", { name: "Créer une collection" })
      .getBoundingClientRect();
    expect(collection.left).toBeGreaterThanOrEqual(header.left);
    expect(collection.right).toBeLessThanOrEqual(header.right + 1);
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
