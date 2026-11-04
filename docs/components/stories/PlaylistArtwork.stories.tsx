import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor, within } from "storybook/test";
import { For } from "solid-js";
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
      <ul class="m3u-library">
        <For each={examples}>
          {(row) => (
            <li>
              <button aria-pressed="false">
                <PlaylistArtwork covers={row.covers} />
                <span class="m3u-row-name">
                  <strong>{row.name}</strong>
                  <small>/music/library/selection.m3u8</small>
                </span>
              </button>
            </li>
          )}
        </For>
      </ul>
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
  const buttons = within(canvasElement).getAllByRole("button");
  const roots = [...canvasElement.querySelectorAll(".playlist-artwork")];
  expect(roots).toHaveLength(6);
  roots.forEach((root, index) => {
    const rect = root.getBoundingClientRect(),
      button = buttons[index]!.getBoundingClientRect();
    expect(rect.width).toBe(48);
    expect(rect.height).toBe(48);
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
  expect(tiles(0)[0]!.width).toBe(48);
  expect(tiles(1).map((r) => [r.width, r.height])).toEqual([
    [24, 48],
    [24, 48],
  ]);
  expect(tiles(2).map((r) => [r.width, r.height])).toEqual([
    [24, 48],
    [24, 24],
    [24, 24],
  ]);
  expect(tiles(3).map((r) => [r.width, r.height])).toEqual(
    Array.from({ length: 4 }, () => [24, 24]),
  );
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
