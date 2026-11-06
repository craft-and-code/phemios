import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { For } from "solid-js";
import { expect, within } from "storybook/test";
import { LabelAlbumsView } from "../../../src/components/LabelAlbumsView";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
const meta = {
  title: "Catalog/LabelAlbums",
  component: LabelAlbumsView,
  args: { loading: false, error: "", ready: true, incomplete: false, children: undefined },
  render: (args) => (
    <LabelAlbumsView
      {...args}
      reference="label:horizons"
      technical={<p>Informations techniques</p>}
      header={
        <header class="artist-hero">
          <div>
            <p class="eyebrow">LABEL</p>
            <h1>Horizons Records</h1>
          </div>
        </header>
      }
      biography={
        <section class="biography">
          <h2>Biographie</h2>
          <p>Label indépendant fictif fondé en 1988, consacré aux paysages sonores.</p>
          <small>
            <a href="https://example.org/label">Source de la biographie</a> · fr · CC BY-SA
          </small>
        </section>
      }
    >
      <div class="album-grid">
        <For each={["Horizons", "Rencontres", "Voyages"]}>
          {(title) => (
            <AlbumCardView
              href="#"
              title={title}
              year="2026"
              artwork={
                <div class="artwork">
                  <span>{title}</span>
                </div>
              }
              actions={null}
            />
          )}
        </For>
      </div>
    </LabelAlbumsView>
  ),
} satisfies Meta<typeof LabelAlbumsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const BiographyAndAlbums: Story = {
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("heading", { name: "Horizons Records" })).toBeVisible();
    expect(c.getByRole("heading", { name: "Biographie" })).toBeVisible();
    expect(c.getByRole("link", { name: "Source de la biographie" })).toHaveAttribute(
      "href",
      "https://example.org/label",
    );
    expect(c.getByRole("heading", { name: "Albums" })).toBeVisible();
    expect(canvasElement.querySelector(".label-toolbar")).toBeNull();
    expect(c.queryByRole("button", { name: "Inverser le tri" })).toBeNull();
    const biography = canvasElement.querySelector(".biography")!.getBoundingClientRect();
    const heading = c.getByRole("heading", { name: "Albums" }).getBoundingClientRect();
    const relations = c.getByRole("link", { name: "Explorer dans Relations" });
    expect(relations.getBoundingClientRect().height).toBeGreaterThanOrEqual(36);
    expect(relations.querySelector("svg")!.getBoundingClientRect().right).toBeLessThan(
      relations.querySelector("span")!.getBoundingClientRect().left,
    );
    expect(relations.closest(".artist-hero")).toBeNull();
    expect(relations.getBoundingClientRect().top).toBeGreaterThan(biography.bottom);
    expect(heading.top).toBeGreaterThan(relations.getBoundingClientRect().bottom);
    const grid = canvasElement.querySelector(".album-grid")!;
    expect(grid.previousElementSibling).toBe(c.getByRole("heading", { name: "Albums" }));
    expect(grid.getBoundingClientRect().top).toBeGreaterThanOrEqual(heading.bottom);
    expect(
      c.getByText("Informations techniques").getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(grid.getBoundingClientRect().bottom);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.labelAlbumsChecked = "passed";
  },
};
export const Narrow: Story = {
  ...BiographyAndAlbums,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
