import { For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { catalogAlbumsForView } from "../../../src/library/filtering";
import type { Album } from "../../../src/library/types";
import { sections } from "../../../src/navigation/routes";
import { Icon } from "../../../src/components/Icon";
const editions: Album[] = [1, 2, 3].map((discCount, index) => ({
  reference: `release:edition-${index}`,
  artist: null,
  title: ["Édition simple", "Horizons · intégrale", "Archives sonores"][index]!,
  year: 2026,
  compilation: index === 2,
  tags: [],
  discCount,
}));
const meta = {
  title: "Catalog/Boxsets",
  component: AlbumCardView,
  args: { title: "", href: "#fixture", year: 2026, artwork: undefined, actions: undefined },
  render: () => (
    <section class="page library-page" style={{ width: "min(720px, 100%)" }}>
      <h1>
        <Icon name="boxsets" /> Coffrets
      </h1>
      <div class="album-grid" style={{ "--album-cover-min": "180px" }}>
        <For each={catalogAlbumsForView(editions, "boxsets")}>
          {(album) => (
            <AlbumCardView
              href={`#/album/${album.reference}`}
              title={album.title}
              year={album.year ?? ""}
              discCount={album.discCount}
              audioFormat="FLAC · 44,1 kHz / 16 bits"
              actions={undefined}
              artwork={
                <div class="artwork" data-palette={album.discCount === 2 ? "1" : "2"}>
                  <span>{album.title}</span>
                </div>
              }
            />
          )}
        </For>
      </div>
    </section>
  ),
} satisfies Meta<typeof AlbumCardView>;
export default meta;
type Story = StoryObj<typeof meta>;
const verify: Story["play"] = ({ canvasElement }) => {
  expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(2);
  expect(
    [...canvasElement.querySelectorAll(".album-disc-count")].map((row) => row.textContent),
  ).toEqual(["2 CD", "3 CD"]);
  expect(sections.findIndex((row) => row.id === "boxsets") + 1).toBe(
    sections.findIndex((row) => row.id === "compilations"),
  );
  canvasElement.dataset.boxsetsChecked = "passed";
};
export const Grid: Story = { play: verify };
export const List: Story = {
  decorators: [
    (Story) => (
      <div class="density-compact">
        <Story />
      </div>
    ),
  ],
  play: verify,
};
