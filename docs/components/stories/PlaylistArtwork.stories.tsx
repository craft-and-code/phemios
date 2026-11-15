import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor, within } from "storybook/test";
import { createSignal } from "solid-js";
import { M3UGallery } from "../../../src/components/M3UGallery";
import { PlaylistArtwork } from "../../../src/components/PlaylistArtwork";
const covers = ["#2c755f", "#875e94", "#b18a48", "#4b6e9a"].map(
  (fill, index) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="${fill}"/><circle cx="64" cy="64" r="38" fill="none" stroke="white" stroke-width="3"/><text x="64" y="75" text-anchor="middle" fill="white" font-size="32">${index + 1}</text></svg>`)}`,
);
const examples = [
  { name: "Album partiel ou complet", covers: covers.slice(0, 1) },
  { name: "Deux albums", covers: covers.slice(0, 2) },
  { name: "Trois albums", covers: covers.slice(0, 3) },
  { name: "Cinq albums · quatre pochettes", covers },
  { name: "Liste sans album identifié", covers: [] },
  { name: "Pochette indisponible", covers: [undefined] },
];
const meta = {
  title: "Library/PlaylistArtwork",
  component: PlaylistArtwork,
  args: { covers },
} satisfies Meta<typeof PlaylistArtwork>;
export default meta;
type Story = StoryObj<typeof meta>;
function gallery(width: string) {
  return (
    <div class="component-frame" style={{ width, "max-width": "100%", padding: "16px" }}>
      <M3UGallery
        rows={examples.map((row, n) => ({
          id: String(n),
          name: row.name,
          path: "/music/library/selection.m3u8",
          track_count: null,
        }))}
        source="Bibliothèque locale"
        covers={(row) => examples[Number(row.id)]!.covers}
        actions={() => null}
        onOpen={() => {}}
      />
    </div>
  );
}
async function check(canvasElement: HTMLElement) {
  await waitFor(() => {
    expect(
      [...canvasElement.querySelectorAll("img")].every(
        (img) => img.complete && img.naturalWidth > 0,
      ),
    ).toBe(true);
  });
  const buttons = [...canvasElement.querySelectorAll(".m3u-picture-button")];
  const roots = [...canvasElement.querySelectorAll(".playlist-artwork")];
  expect(roots).toHaveLength(6);
  roots.forEach((root, index) => {
    const rect = root.getBoundingClientRect(),
      button = buttons[index]!.getBoundingClientRect();
    expect(rect.width).toBeGreaterThan(150);
    expect(Math.abs(rect.height - rect.width)).toBeLessThan(1);
    expect(rect.left).toBeGreaterThanOrEqual(button.left);
    expect(rect.right).toBeLessThanOrEqual(button.right);
    expect(Math.abs((rect.top + rect.bottom - button.top - button.bottom) / 2)).toBeLessThan(1);
    [...root.querySelectorAll(".playlist-artwork-tile")].forEach((tile) => {
      const r = tile.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(rect.left);
      expect(r.right).toBeLessThanOrEqual(rect.right);
      expect(r.top).toBeGreaterThanOrEqual(rect.top);
      expect(r.bottom).toBeLessThanOrEqual(rect.bottom);
    });
  });
  const tiles = (index: number) =>
    [...roots[index]!.querySelectorAll(".playlist-artwork-tile")].map((el) =>
      el.getBoundingClientRect(),
    );
  const size = roots[0]!.getBoundingClientRect().width;
  expect(Math.abs(tiles(0)[0]!.width - size)).toBeLessThan(1);
  for (const [index, proportions] of [
    [
      1,
      [
        [0.5, 1],
        [0.5, 1],
      ],
    ],
    [
      2,
      [
        [0.5, 1],
        [0.5, 0.5],
        [0.5, 0.5],
      ],
    ],
    [3, Array.from({ length: 4 }, () => [0.5, 0.5])],
  ] as const) {
    tiles(index).forEach((tile, n) => {
      expect(Math.abs(tile.width - size * proportions[n]![0]!)).toBeLessThan(1);
      expect(Math.abs(tile.height - size * proportions[n]![1]!)).toBeLessThan(1);
    });
  }
  expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  canvasElement.dataset.playlistArtworkChecked = "passed";
}
export const Gallery: Story = {
  render: () => gallery("430px"),
  play: ({ canvasElement }) => check(canvasElement),
};
export const Narrow: Story = {
  render: () => gallery("250px"),
  play: ({ canvasElement }) => check(canvasElement),
};
export const BrokenImage: Story = {
  args: { covers: ["data:image/png;base64,invalid"] },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("img")).toBeNull());
    expect(canvasElement.querySelector(".playlist-artwork-tile svg")).not.toBeNull();
  },
};

export const Visible: Story = {
  render: () => {
    const [active, setActive] = createSignal(false);
    return (
      <div data-artwork-scroll style={{ height: "240px", "overflow-y": "auto" }}>
        <div style={{ height: "1000px" }} />
        <PlaylistArtwork
          covers={[active() ? covers[0] : undefined]}
          observe={() => {
            setActive(true);
            return () => setActive(false);
          }}
        />
        <output aria-label="Pochette demandée">{active() ? "oui" : "non"}</output>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const state = within(canvasElement).getByLabelText("Pochette demandée");
    const scroll = canvasElement.querySelector<HTMLElement>("[data-artwork-scroll]")!;
    expect(state.textContent).toBe("non");
    expect(canvasElement.querySelector(".playlist-artwork img")).toBeNull();
    scroll.scrollTop = scroll.scrollHeight;
    await waitFor(() => {
      expect(state.textContent).toBe("oui");
      expect(
        canvasElement.querySelector<HTMLImageElement>(".playlist-artwork img")?.naturalWidth,
      ).toBeGreaterThan(0);
    });
    scroll.scrollTop = 0;
    await waitFor(() => expect(state.textContent).toBe("non"));
    canvasElement.dataset.playlistArtworkVisibilityChecked = "passed";
  },
};
