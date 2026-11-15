import { createSignal, For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ReleaseTypeFilter } from "../../../src/components/ReleaseTypeFilter";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import type { Album } from "../../../src/library/types";
import type { ReleaseCategory } from "../../../src/library/release-types";
const albums: Album[] = ["album", "ep", "single", "live", "unknown"].map(
  (releaseCategory, index) => ({
    reference: `release:owned-${index}`,
    artist: "artist:fixture",
    title: ["Horizons", "Interlude", "Un matin", "En concert", "Archives"][index]!,
    year: 2026,
    compilation: false,
    tags: [],
    releaseCategory: releaseCategory as ReleaseCategory,
  }),
);
const meta = {
  title: "Catalog/ReleaseTypes",
  component: ReleaseTypeFilter,
  args: { albums, value: undefined, onChange: () => {} },
  render: (args) => {
    const [category, setCategory] = createSignal<ReleaseCategory>();
    return (
      <section class="page" style={{ width: "min(960px,100%)" }}>
        <h1>Discographie</h1>
        <ReleaseTypeFilter {...args} value={category()} onChange={setCategory} />
        <div class="album-grid" style={{ "--album-cover-min": "180px" }}>
          <For
            each={(args.albums ?? []).filter(
              (album) => !category() || album.releaseCategory === category(),
            )}
          >
            {(album) => (
              <AlbumCardView
                href="#fixture"
                title={album.title}
                year={album.year ?? ""}
                releaseCategory={album.releaseCategory}
                actions={undefined}
                artwork={
                  <div class="artwork" data-palette="2">
                    <span>{album.title}</span>
                  </div>
                }
              />
            )}
          </For>
        </div>
      </section>
    );
  },
} satisfies Meta<typeof ReleaseTypeFilter>;
export default meta;
type Story = StoryObj<typeof meta>;
export const OwnedPublications: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(5);
    await userEvent.click(canvas.getByRole("button", { name: "EP (1)" }));
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(1);
    expect(canvas.getByRole("button", { name: "EP (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(canvasElement.querySelector(".album-release-type")).toHaveTextContent("EP");
    expect(canvas.queryByText("Un matin")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Singles (1)" }));
    expect(canvasElement.querySelector(".album-release-type")).toHaveTextContent("Single");
    await userEvent.click(canvas.getByRole("button", { name: "Tous" }));
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(5);
    canvasElement.dataset.releaseTypesChecked = "passed";
  },
};

export const OnePublicationType: Story = {
  args: { albums: [albums[1]!] },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("group", { name: "Types de publication" })).toBeNull();
    expect(canvas.getByRole("link", { name: /^Interlude$/ })).toBeVisible();
    canvasElement.dataset.singleReleaseTypeChecked = "passed";
  },
};

export const LaterPage: Story = {
  render: (args) => {
    const [category, setCategory] = createSignal<ReleaseCategory>();
    const firstPage = [albums[0]!];
    return (
      <section class="page artist-content" style={{ width: "320px", "max-width": "100%" }}>
        <ReleaseTypeFilter
          {...args}
          albums={firstPage}
          totals={{ album: 51, ep: 1, single: 1 }}
          value={category()}
          onChange={setCategory}
        />
        <div class="album-grid">
          <For
            each={
              category()
                ? albums.filter((album) => album.releaseCategory === category())
                : firstPage
            }
          >
            {(album) => (
              <AlbumCardView
                href="#fixture"
                title={album.title}
                year={album.year ?? ""}
                actions={undefined}
                artwork={
                  <div class="artwork">
                    <span>{album.title}</span>
                  </div>
                }
              />
            )}
          </For>
        </div>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const type = canvas.getByRole("button", { name: "EP (1)" });
    expect(canvas.queryByRole("link", { name: /^Interlude$/ })).toBeNull();
    expect(canvas.getByRole("button", { name: "Albums (51)" })).toBeVisible();
    type.focus();
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByRole("link", { name: /^Interlude$/ })).toBeVisible();
    expect(type).toHaveAttribute("aria-pressed", "true");
    expect(type).toHaveFocus();
    const bounds = canvas
      .getByRole("group", { name: "Types de publication" })
      .getBoundingClientRect();
    for (const button of canvas.getAllByRole("button")) {
      expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right + 1);
    }
    canvasElement.dataset.laterReleaseTypeChecked = "passed";
  },
};
