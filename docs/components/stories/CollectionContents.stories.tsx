import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { For } from "solid-js";
import { CoverFlowView } from "../../../src/components/CoverFlowView";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import type { Album } from "../../../src/library/types";
import { CollectionAlbumsView } from "../../../src/components/CollectionAlbumsView";
function Contents() {
  const albums = ["Horizons", "Lointains", "Rencontres", "Voyages"].map(
    (title, n) => ({ title, reference: `release:fixture-${n}`, year: 2026 }) as Album,
  );
  const artwork = () => (
    <div class="artwork real-art">
      <img
        alt=""
        src={
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#36504d"/><circle cx="100" cy="100" r="65" fill="none" stroke="#b8c8a0"/><text x="100" y="105" text-anchor="middle" fill="white">HORIZONS</text></svg>',
          )
        }
      />
    </div>
  );
  return (
    <main style={{ height: "740px", width: "100%" }}>
      <section class="page result-page personal-page">
        <CollectionAlbumsView
          name="Horizons"
          albums={albums}
          grid={(rows) => (
            <div class="album-grid">
              <For each={rows}>
                {(row) => (
                  <AlbumCardView
                    href="#"
                    title={row.title}
                    year="2026"
                    artwork={artwork()}
                    actions={null}
                  />
                )}
              </For>
            </div>
          )}
          flow={(rows, position, reverse) => (
            <CoverFlowView
              albums={rows}
              position={position}
              reverse={reverse}
              artwork={artwork}
              source={() => null}
              actions={() => null}
            />
          )}
          loading={false}
          error=""
          compact={false}
        />
      </section>
    </main>
  );
}
const meta = {
  title: "Library/CollectionContents",
  render: () => <Contents />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Presentations: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      first = () => canvasElement.querySelector(".album-card")!.getBoundingClientRect();
    const grid = first();
    await userEvent.click(c.getByRole("button", { name: "Liste compacte" }));
    const row = first(),
      width = canvasElement.querySelector(".album-grid")!.getBoundingClientRect().width;
    expect(row.width).toBeGreaterThan(width - 2);
    expect(row.height).toBeLessThan(grid.height * 0.75);
    const cover = canvasElement.querySelector(".album-cover .artwork")!.getBoundingClientRect();
    expect(cover.width).toBeGreaterThan(80);
    expect(cover.width).toBeLessThanOrEqual(112);
    expect(Math.abs(cover.width - cover.height)).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Cover Flow" }));
    await waitFor(() =>
      expect(canvasElement.querySelector(".cover-flow-card.central")).not.toBeNull(),
    );
    const alphabet = canvasElement.querySelector(".cover-flow-alphabet")!;
    expect([...alphabet.querySelectorAll("button")].map((b) => b.textContent).join("")).toBe(
      "#ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    );
    expect(
      within(alphabet as HTMLElement).getByRole("button", { name: "A · Aucun album" }),
    ).toBeDisabled();
    await userEvent.click(
      within(alphabet as HTMLElement).getByRole("button", { name: "V · Voyages" }),
    );
    expect(canvasElement.querySelector(".cover-flow-title")).toHaveTextContent("Voyages");
    const stage = canvasElement.querySelector(".cover-flow-stage")!.getBoundingClientRect();
    expect(stage.height).toBeGreaterThan(350);
    await waitFor(() => {
      const image = canvasElement
        .querySelector(".cover-flow-card.central .artwork")!
        .getBoundingClientRect();
      expect(image.width).toBeGreaterThan(Math.min(240, stage.width * 0.35));
    });
    expect(stage.bottom).toBeLessThanOrEqual(
      canvasElement.querySelector("main")!.getBoundingClientRect().bottom,
    );
    canvasElement.dataset.collectionContentsChecked = "passed";
  },
};

export const Narrow: Story = {
  ...Presentations,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const SidebarCoverFlow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "200px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Cover Flow" }));
    const stage = canvasElement.querySelector(".cover-flow-stage")!.getBoundingClientRect();
    const cover = canvasElement.querySelector(".cover-flow-card.central")!.getBoundingClientRect();
    expect(cover.width).toBeGreaterThan(stage.width / 2);
    expect(cover.left).toBeGreaterThanOrEqual(stage.left - 1);
    expect(cover.right).toBeLessThanOrEqual(stage.right + 1);
    canvasElement.dataset.sidebarCoverFlowChecked = "passed";
  },
};
